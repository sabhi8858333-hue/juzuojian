/**
 * 评分：把「这份东西能不能投」拆成七个数，再指出该改哪。
 *
 * 两条腿走路，缺一条都能出结果：
 * 1. 规则分——数场次、量台词、找 AI 味词、看镜头时长。离线可用，同样的稿子永远同样的分。
 * 2. AI 评委分——有 Key 时按赛道权重和评分锚点逐项打分，必须引原文当证据。
 * 最终分 = AI × 0.6 + 规则 × 0.4；AI 挂了就只报规则分，并在报告里写清楚。
 *
 * ⚠️ 口径是「扣分制」，不是加分制。
 * 从 100 分起，每查到一处确实能改的地方，按严重度扣 2–30 分；挑不出毛病就是 100。
 * 原来的写法是「70 分起，做对一件加几分」，天花板只有 84——用户照着意见改到完美，
 * 分数也永远上不去，更别提 100。用户的原话是"一步步给建议修改，最终修改成 100 分"，
 * 加分制根本兑现不了这句话，所以整组重写成扣分。
 *
 * 口径参考：大学生电影节 / 大广赛 / 学院奖那类初评看的东西（主题、叙事、人物、视听、
 * 完成度、创新），加上平台短剧另外看的（前 3 秒、爽点密度、集尾钩）。
 * 四条赛道权重不同，同一份稿子换赛道分数会变——这是故意的。
 */

export const DIMENSIONS = [
  { id: 'theme', name: '主题与立意', hint: '到底想说什么，值不值得拍' },
  { id: 'story', name: '叙事结构', hint: '有没有推进，转折站不站得住' },
  { id: 'character', name: '人物', hint: '想要什么，代价是什么' },
  { id: 'dialogue', name: '台词', hint: '像不像人话，有没有潜台词' },
  { id: 'visual', name: '视听语言', hint: '能不能拍出来，镜头有没有信息' },
  { id: 'pace', name: '节奏与完成度', hint: '时长对不对，结尾收没收住' },
  { id: 'original', name: '创新与记忆点', hint: '有没有一个别人忘不掉的点' }
];

/** 四条赛道。权重加起来都是 100，别随手改单项——要改就整组一起配平 */
export const TRACKS = [
  {
    id: 'film', name: '剧情短片', note: '电影节 / 大广赛 / 学院奖',
    weights: { theme: 18, story: 22, character: 16, dialogue: 12, visual: 16, pace: 8, original: 8 }
  },
  {
    id: 'vertical', name: '竖屏短剧', note: '平台短剧 / 小程序剧',
    weights: { theme: 8, story: 18, character: 10, dialogue: 18, visual: 8, pace: 26, original: 12 }
  },
  {
    id: 'ad', name: '广告 / 宣传片', note: '品牌片 / 招生片 / 公益广告',
    weights: { theme: 16, story: 14, character: 6, dialogue: 12, visual: 22, pace: 18, original: 12 }
  },
  {
    id: 'doc', name: '实验 / 纪录', note: '作者表达 / 纪录观察',
    weights: { theme: 20, story: 12, character: 10, dialogue: 6, visual: 26, pace: 12, original: 14 }
  }
];

export function trackById(id) {
  return TRACKS.find(t => t.id === id) || TRACKS[0];
}

/* ---------------- 可一键应用的改法 ----------------
 *
 * 用户的原话是"评分后给出的建议，让这个建议可以直接更改保存"。
 * 光有一句"台词太长要压"没用——他还得自己找到那一镜、自己想一句新的、自己改。
 * 所以让评委除了说"改什么"，再给一个机器能执行的 patch：
 *   改某一镜的某个字段 / 替换正文里的一段 / 改人物卡
 * 面板上点一下就直接落到项目里并存盘。
 *
 * 安全边界：只认这几个 op 和这几个字段，长度也卡死。
 * 模型偶尔会编出不存在的镜头号或空内容，宁可这条不给按钮，也不要写坏用户的稿子。
 */
export const PATCH_SHOT_FIELDS = ['dur', 'size', 'camera', 'space', 'light', 'visual', 'change', 'line', 'transition'];
// 六项定妆也能单独改：整段 look 一起改会把用户已经写好的其它项盖掉
export const PATCH_CAST_FIELDS = ['name', 'role', 'look', 'age', 'hair', 'face', 'body', 'outfit', 'prop'];

export function sanitizePatch(p, kind) {
  if (!p || typeof p !== 'object') return null;
  const op = String(p.op || '').trim();

  if (op === 'setShot') {
    if (kind !== 'shots' && kind !== 'film') return null;
    const no = Number(p.no);
    const field = String(p.field || '').trim();
    const value = String(p.value == null ? '' : p.value).slice(0, 400);
    if (!Number.isInteger(no) || no <= 0) return null;
    if (!PATCH_SHOT_FIELDS.includes(field)) return null;
    if (field === 'dur') {
      const d = Number(value);
      if (!Number.isFinite(d) || d <= 0 || d > 30) return null;
      return { op, no, field, value: Math.round(d * 10) / 10 };
    }
    if (!value.trim()) return null;
    return { op, no, field, value: value.trim() };
  }

  if (op === 'replaceText') {
    if (kind !== 'script') return null;
    const find = String(p.find || '').slice(0, 200);
    const replace = String(p.replace == null ? '' : p.replace).slice(0, 800);
    if (find.trim().length < 4) return null;   // 太短的 find 会误伤别处
    if (!replace.trim()) return null;
    return { op, find, replace };
  }

  if (op === 'setCast') {
    if (kind !== 'film') return null;
    const name = String(p.name || '').trim().slice(0, 20);
    const field = String(p.field || '').trim();
    const value = String(p.value == null ? '' : p.value).trim().slice(0, 120);
    if (!name || !value) return null;
    if (!PATCH_CAST_FIELDS.includes(field)) return null;
    return { op, name, field, value };
  }

  return null;
}

/** 这条改法能不能真的落地（给面板决定要不要显示「应用」按钮） */
export function patchLabel(p) {
  if (!p) return '';
  if (p.op === 'setShot') return `改第 ${p.no} 镜的「${SHOT_FIELD_NAME[p.field] || p.field}」`;
  if (p.op === 'replaceText') return '替换正文里的一段';
  if (p.op === 'setCast') return `改人物卡「${p.name}」`;
  return '';
}

const SHOT_FIELD_NAME = {
  dur: '时长', size: '景别', camera: '运镜', space: '空间', light: '光线',
  visual: '画面', change: '变化', line: '台词', transition: '接法'
};

/**
 * 等级。100 单独一档：扣分制下"一分没扣"是个有意义的状态，
 * 混在 A 里会让用户以为"99 和 90 差不多"。
 */
export function gradeOf(total) {
  const n = Number(total) || 0;
  if (n >= 100) return { letter: 'S', label: '满分：挑不出该改的地方', tone: 'ok' };
  if (n >= 92) return { letter: 'A', label: '可以投了', tone: 'ok' };
  if (n >= 84) return { letter: 'B', label: '改一两处就能投', tone: 'ok' };
  if (n >= 72) return { letter: 'C', label: '问题明显，先改结构', tone: 'warn' };
  if (n >= 60) return { letter: 'D', label: '还没成形，先重写', tone: 'err' };
  return { letter: 'E', label: '离能投还差得远', tone: 'err' };
}

const clamp = n => Math.max(0, Math.min(100, Math.round(n)));
const count = (re, s) => (String(s).match(re) || []).length;

/* ---------------- 文本分析 ---------------- */

const AI_WORDS = [
  '仿佛', '似乎', '不禁', '缓缓', '涌上', '五味杂陈', '莫名', '一丝', '不由得',
  '这一刻', '空气凝固', '沉默了片刻', '轻轻地', '深深地', '微微一笑', '若有所思'
];
const CLICHE = ['泪水', '命运', '阳光洒', '心头一暖', '心如刀割', '撕心裂肺', '意味深长', '苦涩地笑'];
const ACTION_WORDS = /推|拉|走|跑|坐|站|放|递|捏|转|停|点|拿|关|打开|摸|擦|扔|挡|拽|抱|靠|蹲|起身|回头|低头|抬头|踢|拍|指|跪|扑|躲|退|冲|掏|按|压|塞|掀|扶|搂|捶|攥|攥着|咬|咽|盯|瞥|扫|抖|缩/g;
/*
 * 欲望词。
 *
 * 原来只有"想要/必须/非要"这几个人，实测一份很硬的稿子（"我不卖。我要你把它修好"）
 * 一个都没匹配上，直接扣 20 分主题——这是词表的锅，不是稿子的锅。
 * 人和人较劲的时候说的是"我不""我要""不肯""除非"，这些都算意志。
 */
const DESIRE = /想要|我要|我不|不想|必须|不能|非要|偏要|一定要|阻止|逼|要是|除非|否则|赌|求|不许|给我|不肯|不愿|拒绝|只要|就算|换我/g;
const TURN = /但是|可是|却|结果|没想到|原来|反而|突然|就在这时|然而|偏偏|不料/g;
const LIGHT = /光|影|窗|灯|雨|雪|夜|昏|亮|暗|阳光|月光|霓虹|烟|阴影|反光/g;
const EMOTION_TELL = /他很难过|她很伤心|他很生气|他很痛苦|她很开心|心里很难受|十分难过|非常愤怒|心里一紧|心中一沉/g;
// 说教只看句式。原来的"人生/命运/意义"和 abstractHits 重复，同一句话被扣两次
const SERMON = /你知道吗|其实我|我早就|你应该|你明白吗|这就是|人活着|这个世界/g;

/** 中文数字，场次头要认「第一场」这种写法 */
const CN_NUM = '零〇一二三四五六七八九十百两';

/**
 * 场次头。
 *
 * 以前只认「场1」和行首的「内景」。用户润色一遍，模型把场次头写成
 * 「第一场　内景：宿舍　日」——内容一个字没变，分数却掉了 15 分（叙事）+ 14 分（视听），
 * 因为识别不到场次就等于"没有分场结构"。格式兼容不是宽容，是别把排版当成内容。
 */
const SCENE_RE = new RegExp(
  '^\\s*(?:[【\\[]\\s*)?(?:第\\s*[0-9' + CN_NUM + ']+\\s*场|场\\s*[0-9' + CN_NUM + ']+|[0-9]+\\s*[.、]\\s*(?:内|外))'
  + '|^\\s*(?:内景|外景|内|外)\\s'
);

/** 场次头里有没有交代地点和日夜（拍摄时缺一个都定不了机位） */
const SCENE_FULL_RE = /(内景|外景|内|外).{0,24}(日|夜|晨|昏|黄昏|清晨)|(日|夜|晨|昏|黄昏|清晨).{0,24}(内景|外景|内|外)/;

/**
 * 台词行：行首 1–8 字的人名 + 可选的括号动作提示 + 冒号。
 *
 * 润色最容易动的就是这里：模型爱把「小周：你什么时候走」改成
 * 「小周（捏着钥匙，声音发闷）：你什么时候走」。括号一加，旧正则就认不出来了，
 * 台词行数、说话人数、台词占比全跟着掉——分掉了，但稿子其实更好读了。
 */
const DIALOGUE_RE = /^([^\s：:【】（）()]{1,8})(?:\s*[（(][^）)]{0,24}[）)])?\s*[：:]\s*(\S.*)$/;

/** 把剧本正文拆成可统计的量。别小看这一层，后面七个维度全靠它 */
export function analyzeScript(text) {
  const raw = String(text || '');
  const t = raw.trim();
  const lines = t.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  const chars = t.replace(/\s/g, '').length;

  const sceneLines = lines.filter(l => SCENE_RE.test(l));
  const scenes = sceneLines.length;
  const sceneFull = sceneLines.filter(l => SCENE_FULL_RE.test(l)).length;

  // 台词行：行首是 1–8 个字的人名 + 冒号，且不是场次行
  const dialogueRows = [];
  for (const l of lines) {
    if (SCENE_RE.test(l)) continue;
    const m = DIALOGUE_RE.exec(l);
    if (!m) continue;
    // 「内景：宿舍」这种标注行不算台词
    if (/^(内景|外景|内|外|场|时间|地点|人物|道具|备注)$/.test(m[1])) continue;
    dialogueRows.push({ raw: l, speaker: m[1].trim(), say: m[2] });
  }
  const dialogueLines = dialogueRows.map(r => r.speaker + '：' + r.say);
  const speakers = [...new Set(dialogueRows.map(r => r.speaker))]
    .filter(n => n && !/^(旁白|字幕|画外音|画外|众人|所有人|镜头|独白)$/.test(n));

  const speechChars = dialogueRows.reduce((n, r) => n + r.say.replace(/\s/g, '').length, 0);
  const sayLengths = dialogueRows.map(r => r.say.replace(/\s/g, '').length);
  const avgLine = sayLengths.length ? Math.round(speechChars / sayLengths.length) : 0;
  const maxLine = sayLengths.length ? Math.max(...sayLengths) : 0;
  const dialogueRatio = lines.length ? dialogueLines.length / lines.length : 0;

  // 用原始行比对，不要用「人名：台词」拼回来——原文写的是半角冒号，
  // 拼回来是全文冒号，比对失败，台词行会被算成动作行，动作密度跟着虚高
  const dialogueSet = new Set(dialogueRows.map(r => r.raw));
  const sceneSet = new Set(sceneLines);
  const actionLines = lines.filter(l => !dialogueSet.has(l) && !sceneSet.has(l));

  const actionVerbs = count(ACTION_WORDS, actionLines.join('\n'));
  const aiHits = AI_WORDS.reduce((n, w) => n + count(new RegExp(w, 'g'), t), 0);
  const clicheHits = CLICHE.reduce((n, w) => n + count(new RegExp(w, 'g'), t), 0);
  const turnHits = count(TURN, t);
  const desireHits = count(DESIRE, t);
  const lightHits = count(LIGHT, t);
  const emotionTell = count(EMOTION_TELL, t);
  const sermon = count(SERMON, t);
  const abstractHits = ['人生', '命运', '意义', '灵魂', '世界', '时间'].reduce((n, w) => n + count(new RegExp(w, 'g'), t), 0);

  const asks = count(/[？?]/g, t);
  const firstLine = lines[0] || '';
  const lastLine = lines[lines.length - 1] || '';
  // 开场检查看前 4 行，不是只看第一行：第一行写环境、第二行就进冲突，是正常写法
  const opensWithConflict = /[？?！!]|不|别|滚|走开|凭什么|你敢/.test(lines.slice(0, 4).join(" ").slice(0, 160));
  // ACTION_WORDS 带 g，配 .test() 会记住 lastIndex，一会儿真一会儿假——这里必须用无 g 的副本
  const endsOnAction = new RegExp(ACTION_WORDS.source).test(lastLine);

  return {
    chars, lines: lines.length, scenes, sceneLines, sceneFull,
    dialogueLines: dialogueLines.length, speakers, speechChars, avgLine, maxLine, dialogueRatio,
    actionLines: actionLines.length, actionVerbs,
    aiHits, clicheHits, turnHits, desireHits, lightHits, emotionTell, sermon, abstractHits, asks,
    firstLine, lastLine, opensWithConflict, endsOnAction,
    perKChars: chars ? actionVerbs / (chars / 1000) : 0
  };
}

/** 估算读出来要多久（秒） */
export function estimateSeconds(text, wps = 4.5) {
  const m = analyzeScript(text);
  const speed = Math.max(2, Number(wps) || 4.5);
  return Math.round(m.speechChars / speed + m.actionLines * 2.2);
}

/* ---------------- 剧本 ---------------- */

/**
 * 剧本的规则分（扣分制）。
 *
 * 每一处扣分都带着"为什么"和"怎么改"，因为用户真正要的是那两句，不是数字。
 * 只在**有证据**时扣：写镜头表时不硬评立意，就是因为那里真的看不出立意。
 */
export function scoreScriptLocal({ text, trackId = 'film', targetSeconds = 0, wps = 4.5 } = {}) {
  const m = analyzeScript(text);
  const issues = [];
  const cuts = Object.fromEntries(DIMENSIONS.map(d => [d.id, 0]));

  // 一处问题 = 一条意见 + 一笔扣分。分开写会让"报告里说的"和"分里扣的"对不上
  const cut = (dim, points, level, where, why, fix, patch) => {
    cuts[dim] += points;
    issues.push({ level, where, why, fix, ...(patch ? { patch } : {}) });
  };
  const add = (level, where, why, fix, patch) => issues.push({ level, where, why, fix, ...(patch ? { patch } : {}) });

  if (!m.chars) {
    const dims = {};
    for (const d of DIMENSIONS) dims[d.id] = { score: 0, note: '还没有内容' };
    return {
      dims, total: 0,
      issues: [{ level: 'fatal', where: '全文', why: '内容是空的', fix: '先贴一段剧本，或者去「创作 → 剧本生成」写一场。' }],
      metrics: m, seconds: 0
    };
  }

  /* 主题：欲望词、是否停在抽象概念上 */
  if (m.desireHits === 0) {
    cut('theme', 20, 'major', '全文', '通篇没有一个人"想要什么"，事情在发生，但没人非得到它不可。',
      '给主角一个当场必须拿到的具体东西（一把钥匙、一个签名、一句道歉），再让一个人挡着。');
  } else if (m.desireHits === 1) {
    cut('theme', 8, 'minor', '全文', '只有一处"想要"，欲望没形成压力。', '让这个想要的东西被第二个人抢一次，欲望才有对抗。');
  }
  if (m.abstractHits >= 4) {
    cut('theme', 10, 'minor', '全文', `"人生/命运/意义"这类大词出现 ${m.abstractHits} 次，主题是靠说出来的。`,
      '把这些词删掉，换成一个能拍到的动作或物件，让观众自己得出这个意思。');
  }
  if (m.dialogueLines === 0) cut('theme', 8, 'major', '全文', '整篇没有一句台词，主题只能靠旁白交代。', '给主角一句能暴露处境的话，哪怕只有六个字。');

  /* 叙事结构：场次数量 + 转折 + 结尾 */
  if (m.scenes === 0) {
    cut('story', 35, 'fatal', '全文', '没有一场戏的头（"场1 内景 …"），读的人不知道时空在哪切。',
      '每场开头写一行：场号 + 内/外景 + 地点 + 日/夜。这是格式，也是剪辑点。');
  } else if (m.scenes === 1) {
    cut('story', 22, 'major', '全文', '只有 1 场戏，没有"之前/之后"，也就没有推进。',
      '至少再写一场：主角带着这一场的结果，去另一个地方找另一个人。');
  } else if (m.scenes <= 3) {
    cut('story', 8, 'minor', '全文', `${m.scenes} 场戏略少，第二场多半只是把第一场的话再说一遍。`,
      '补一场"拿到了但多出新麻烦"的戏，让主角的选择变贵。');
  } else if (m.scenes > 8) {
    cut('story', 8, 'minor', '全文', `${m.scenes} 场对短片偏多，容易每场只够交代、不够发生。`,
      '合并功能重复的场：同一件事只留最狠的那一场。');
  }
  // 只数转折词会误伤：靠对话互相试探推动的戏，一个"但是"都不用
  if (m.turnHits === 0 && m.asks < 3) {
    cut('story', 14, 'major', '全文', '没有任何转折词，事情是平着走完的。',
      '在中段加一次"拿到了但多出新麻烦"，让主角的选择变贵。');
  }
  // 结尾只看两件事：停在动作上，还是停在总结上。别让人物替你讲道理
  if (!m.endsOnAction) {
    cut('story', 10, 'major', '最后一场', '结尾停在情绪或总结上，不是动作。',
      '把最后一句改成一个动作：他做了什么、放下了什么、走向哪里。别让人物总结人生。');
  }

  /* 人物：说话的人有几个，主角有没有主动动作 */
  const nSpk = m.speakers.length;
  if (nSpk === 0) {
    cut('character', 40, 'fatal', '全文', '没有一句台词，所有人都是"他/她"。',
      '至少给主角一句能暴露他处境的话，哪怕只有六个字。');
  } else if (nSpk === 1) {
    cut('character', 22, 'major', '全文', `只有 ${m.speakers[0]} 一个人在说话，戏是独白不是对手戏。`,
      '给对面的人一句顶回去的台词——冲突要靠两个人拧出来。');
  } else if (nSpk > 4) {
    cut('character', 10, 'minor', '全文', `${nSpk} 个人物在 1 场戏里说话，观众来不及记住谁是谁。`,
      '砍掉功能重复的角色，或者用一句标志性台词让人记住。');
  }
  if (m.actionVerbs < 6) {
    cut('character', 8, 'minor', '全文', `主动动作只有 ${m.actionVerbs} 处，人物基本在"被发生"。`,
      '让他主动做一件事：不是"他被推倒"，是"他抓住对方的手腕"。');
  }

  /* 台词：占比、句长、说教、AI 味 */
  if (m.dialogueLines === 0) {
    cut('dialogue', 45, 'fatal', '全文', '一句台词都没有。', '至少在转折处给两句对话，让观众听见人的立场。');
  } else {
    if (m.dialogueRatio < 0.12) {
      cut('dialogue', 16, 'major', '全文', `台词只占 ${Math.round(m.dialogueRatio * 100)}%，几乎全是叙述。`,
        '让人物自己说，别让旁白替他解释。');
    } else if (m.dialogueRatio > 0.8) {
      cut('dialogue', 10, 'minor', '全文', `台词占 ${Math.round(m.dialogueRatio * 100)}%，画面没有自己的信息。`,
        '留两处只有动作没有台词的段落，让镜头说话。');
    }
    if (m.avgLine > 32) {
      cut('dialogue', 14, 'major', '台词', `平均一句 ${m.avgLine} 字，人不会一口气说这么长。`,
        '把长句拆成两三个短句，中间插一个动作。');
    } else if (m.avgLine > 22) {
      cut('dialogue', 6, 'minor', '台词', `平均一句 ${m.avgLine} 字，偏书面。`, '再压掉三分之一，能删的形容词全删。');
    }
    if (m.maxLine > 60) {
      cut('dialogue', 8, 'major', '台词', `最长一句 ${m.maxLine} 字，念到一半观众就丢了。`,
        '把这一句拆成三句，中间给对方两次反应。');
    }
    if (m.sermon >= 3) {
      cut('dialogue', 10, 'minor', '台词', '有说教/解释型台词（"你知道吗/其实我…"）。', '把解释改成反问或沉默，让对面的人接不住。');
    }
    if (m.aiHits >= 3) {
      cut('dialogue', 14, 'major', '台词/叙述', `"仿佛/不禁/缓缓"这类词出现 ${m.aiHits} 次，一眼 AI 味。`,
        '换成具体动作：不写"他缓缓坐下"，写"他坐下，椅子响了一声"。');
    } else if (m.aiHits > 0) {
      cut('dialogue', 5, 'minor', '台词/叙述', `"${AI_WORDS.find(w => String(text).includes(w)) || '仿佛'}"这类词出现 ${m.aiHits} 次，读着像套话。`,
        '能删就删，删不掉就换成一个能看见的动作。');
    }
  }

  /* 视听：场景头、动作密度、情绪直述 */
  if (m.sceneLines.length < m.scenes || (m.scenes > 0 && m.sceneFull < m.scenes)) {
    cut('visual', 8, 'minor', '场次行', '场次头写得不全，拍摄时分不清内景外景和日夜。',
      '统一写成"场1 内景 宿舍 日"，三个信息一个都别省。');
  }
  if (m.perKChars < 4) {
    cut('visual', 16, 'major', '全文', `每一千字只有 ${Math.round(m.perKChars)} 个动作动词，画面几乎不动。`,
      '把心理描写改成动作：不写"他很紧张"，写"他把杯子挪了三次"。');
  }
  if (m.emotionTell > 0) {
    cut('visual', 10, 'major', '全文', `直接写情绪（"他很难过"）${m.emotionTell} 处，这是给演员的备注，不是画面。`,
      '删掉情绪词，只留能拍到的动作和物件。');
  }
  if (m.lightHits < 3) {
    cut('visual', 5, 'minor', '全文', `只有 ${m.lightHits} 处光影/环境词，画面没有时间感。`,
      '给每场一句光线：午后从左边窗户切进来、声控灯闪了一下。');
  }

  /* 节奏：估算时长 vs 目标时长、开场 */
  const seconds = estimateSeconds(text, wps);
  if (targetSeconds > 0) {
    const ratio = seconds / targetSeconds;
    if (ratio < 0.5) {
      cut('pace', 30, 'fatal', '全文', `现在只够 ${seconds} 秒，目标 ${targetSeconds} 秒——差一半，现场会空。`,
        `再加 ${Math.max(1, Math.ceil((targetSeconds - seconds) / 20))} 场戏，或者把每场写透一点。`);
    } else if (ratio < 0.8) {
      cut('pace', 14, 'major', '全文', `${seconds} 秒对 ${targetSeconds} 秒的目标，短了 ${Math.round((1 - ratio) * 100)}%。`,
        '补一场"反应—纠结—决定"，让人喘口气再上。');
    } else if (ratio > 1.4) {
      cut('pace', 18, 'major', '全文', `${seconds} 秒超出目标 ${targetSeconds} 秒太多，成片会被剪碎。`,
        '删掉功能重复的过场，优先保冲突场。');
    }
  }
  if (!m.opensWithConflict) {
    cut('pace', 8, 'minor', '第一句', '开场是交代，不是冲突。', '第一句直接给一个反常画面或一句顶回去的话，背景放到第三句以后。');
  }

  /* 创新：陈词滥调、动作细节 */
  if (m.clicheHits >= 3) {
    cut('original', 18, 'major', '全文', `"泪水/微微一笑/心头一暖"这类陈词 ${m.clicheHits} 处。`,
      '换成只有这个人物会做的动作：他擦桌子擦到桌角，不停。');
  } else if (m.clicheHits > 0) {
    cut('original', 7, 'minor', '全文', `有 ${m.clicheHits} 处陈词。`, '换成一个具体的、只有这个人会做的动作。');
  }
  if (m.actionVerbs < 12) {
    cut('original', 6, 'minor', '全文', `具体动作 ${m.actionVerbs} 处，细节撑不起记忆点。`,
      '找一个别人不会写的物件：不是"钥匙"，是"贴了胶布的钥匙"。');
  }
  if (m.lightHits < 5) cut('original', 4, 'minor', '全文', '画面里没有反复出现的光影意象，记不住。', '给全片定一个光：一直有雨、一直只有台灯。');

  const dims = {};
  for (const d of DIMENSIONS) {
    const lost = Math.min(100, cuts[d.id]);
    dims[d.id] = { score: clamp(100 - lost), note: noteOfScript(d.id, m, seconds, targetSeconds) };
  }
  return { dims, total: totalOf(dims, trackId), issues: pickIssues(issues), metrics: m, seconds };
}

function noteOfScript(id, m, seconds, targetSeconds) {
  switch (id) {
    case 'theme': return `欲望词 ${m.desireHits} 处，抽象大词 ${m.abstractHits} 处`;
    case 'story': return `${m.scenes} 场 · 转折 ${m.turnHits} 处 · 结尾${m.endsOnAction ? '落在动作上' : '停在情绪上'}`;
    case 'character': return `${m.speakers.length} 个说话的人 · 主动动作 ${m.actionVerbs} 处`;
    case 'dialogue': return `${m.dialogueLines} 句台词 · 平均 ${m.avgLine} 字 · AI 味词 ${m.aiHits} 个`;
    case 'visual': return `动作密度 ${Math.round(m.perKChars)}/千字 · 光影词 ${m.lightHits} 处`;
    case 'pace': return `估算 ${seconds} 秒${targetSeconds ? ` / 目标 ${targetSeconds} 秒` : ''}`;
    case 'original': return `陈词 ${m.clicheHits} 处 · 具体动作 ${m.actionVerbs} 处`;
    default: return '';
  }
}

/* ---------------- 镜头脚本 / 分镜表 ---------------- */

export function scoreShotsLocal({ shots = [], trackId = 'film', targetSeconds = 0 } = {}) {
  const issues = [];
  const cuts = Object.fromEntries(DIMENSIONS.map(d => [d.id, 0]));
  const cut = (dim, points, level, where, why, fix, patch) => {
    cuts[dim] += points;
    issues.push({ level, where, why, fix, ...(patch ? { patch } : {}) });
  };
  const list = Array.isArray(shots) ? shots.filter(Boolean) : [];
  const n = list.length;

  if (!n) {
    const dims = {};
    for (const d of DIMENSIONS) dims[d.id] = { score: 0, note: '还没有镜头' };
    return { dims, total: 0, issues: [{ level: 'fatal', where: '全片', why: '一个镜头都没有', fix: '先把剧本贴进「分镜 → 分镜表」，点「拆解成分镜」。' }], metrics: { n: 0 }, seconds: 0 };
  }

  const durs = list.map(s => Number(s.dur) || 0);
  const totalSec = durs.reduce((a, b) => a + b, 0);
  const sizes = list.map(s => String(s.size || '').trim()).filter(Boolean);
  const moves = list.map(s => String(s.camera || '').trim()).filter(Boolean);
  const withLine = list.filter(s => String(s.line || '').trim());
  const longLines = withLine.filter(s => String(s.line).replace(/\s/g, '').length > 30);
  const longShots = list.filter(s => (Number(s.dur) || 0) > 12);
  const emptyShots = list.filter(s => !String(s.visual || '').trim() && !String(s.line || '').trim());
  const sceneSet = new Set(list.map(s => String(s.scene || '').trim()).filter(Boolean));
  const sizeTop = topShare(sizes);
  const moveTop = topShare(moves);

  if (emptyShots.length) {
    cut('visual', Math.min(45, emptyShots.length * 15), 'major', '全片', `${emptyShots.length} 个镜头没有画面内容也没有台词，拍的时候会空镜。`,
      '给每个镜头写一句"看得见什么"：谁、在哪、做什么。');
  }
  if (sizeTop.share >= 0.7 && n >= 6) {
    cut('visual', 12, 'minor', '全片', `景别几乎全是"${sizeTop.value}"（${Math.round(sizeTop.share * 100)}%），画面没有呼吸。`,
      '按"全景交代—中景推进—近景/特写给情绪"排一遍，别一路同一种。');
  }
  if (moveTop.share >= 0.8 && n >= 6) {
    cut('visual', 10, 'minor', '全片', `运镜 ${Math.round(moveTop.share * 100)}% 都是"${moveTop.value}"。`,
      '至少三处换成推近/横移/手持，用来标记情绪变化。');
  }
  if (longShots.length) {
    cut('visual', Math.min(40, longShots.length * 16), 'major', '全片', `${longShots.length} 个镜头超过 12 秒，观众会走神。`,
      '超过 12 秒的镜头拆成两个：一个给信息，一个给反应。');
    // 这条规则引擎自己就能算，所以直接给可执行的改法（不用等 AI 评委）
    for (const s of longShots.slice(0, 2)) {
      const d = Number(s.dur) || 0;
      issues.push({
        level: 'minor',
        where: `第 ${s.no} 镜`,
        why: `这一镜 ${d} 秒，超过 12 秒观众会走神`,
        fix: `先压到 ${Math.max(4, Math.min(8, Math.round(d * 0.6)))} 秒试试；真的需要长镜就拆成两镜`,
        patch: { op: 'setShot', no: Number(s.no), field: 'dur', value: Math.max(4, Math.min(8, Math.round(d * 0.6))) }
      });
    }
  }

  const avg = totalSec / n;
  if (avg < 1.5) {
    cut('pace', 14, 'minor', '全片', `平均每镜 ${avg.toFixed(1)} 秒，碎得像 PPT。`,
      '把同场景、同目的的镜头合并，让一个镜头干一件事但干满。');
  }
  if (avg > 9) {
    cut('pace', 18, 'major', '全片', `平均每镜 ${avg.toFixed(1)} 秒，节奏拖。`,
      '把长镜里的动作拆成"起因—反应"，中间那刀切在动作发生的一瞬间。');
  }
  if (targetSeconds > 0) {
    const ratio = totalSec / targetSeconds;
    if (ratio < 0.7 || ratio > 1.4) {
      cut('pace', 20, 'major', '全片', `镜头总长 ${Math.round(totalSec)} 秒，目标 ${targetSeconds} 秒，差 ${Math.round(Math.abs(ratio - 1) * 100)}%。`,
        ratio < 1 ? '补反应镜头和空镜，别靠拉长单镜凑时间。' : '先删重复交代的镜头，再考虑压台词。');
    }
  }

  if (sceneSet.size <= 1 && n > 6) {
    cut('story', 14, 'major', '全片', '所有镜头都在同一个场景里，没有空间变化。',
      '至少换一次景：让主角走出去，或者让另一个人进来。');
  }
  if (n > 90) cut('story', 12, 'minor', '全片', `${n} 个镜头对短片太多，剪完会像流水账。`, '按"每场只留一个最狠的动作"删一遍。');

  if (!withLine.length) {
    cut('dialogue', 30, 'major', '全片', '没有一句台词，全靠画面叙事——除非你是默片，否则观众会累。',
      '关键转折处给一句台词，哪怕只有四个字。');
  } else if (longLines.length) {
    cut('dialogue', Math.min(30, longLines.length * 8), 'major', '台词', `${longLines.length} 句台词超过 30 字，一镜念不完。`,
      '把长台词拆到两个镜头里，中间给对方一个反应。');
  }
  if (withLine.length / n > 0.8) {
    cut('dialogue', 8, 'minor', '全片', '几乎每个镜头都在说话，画面没有静下来的地方。', '留三个只有动作的镜头。');
  }
  if (withLine.length < 3) cut('character', 12, 'minor', '全片', '有台词的镜头不到 3 个，人物只有动作没有立场。', '给关键人物各留一句能表明态度的话。');
  if (new Set(sizes).size < 3) cut('original', 10, 'minor', '全片', '只用了不到 3 种景别，视听上没有自己的语汇。', '给情绪点各配一个专门的景别，别全用中景。');

  const notes = {
    theme: '镜头表看不出立意，这一维不扣分（要评立意请给剧本打分）',
    story: `${sceneSet.size} 个场景 · ${n} 个镜头`,
    character: `${withLine.length} 个台词镜`,
    dialogue: `${withLine.length} 个台词镜 · 超长 ${longLines.length} 句`,
    visual: `${n} 镜 · ${new Set(sizes).size} 种景别 · 超 12 秒 ${longShots.length} 个`,
    pace: `总长 ${Math.round(totalSec)} 秒 · 平均 ${avg.toFixed(1)} 秒/镜${targetSeconds ? ` / 目标 ${targetSeconds} 秒` : ''}`,
    original: `${new Set(sizes).size} 种景别 · ${sceneSet.size} 个场景`
  };
  const dims = {};
  for (const d of DIMENSIONS) dims[d.id] = { score: clamp(100 - Math.min(100, cuts[d.id])), note: notes[d.id] || '' };

  return { dims, total: totalOf(dims, trackId), issues: pickIssues(issues), metrics: { n, totalSec, avg, scenes: sceneSet.size }, seconds: Math.round(totalSec) };
}

/* ---------------- 成片 ---------------- */

export function scoreFilmLocal({ project = {}, trackId = 'film', voice = false, music = false } = {}) {
  const shots = Array.isArray(project.shots) ? project.shots : [];
  const clips = project.clips || {};
  const issues = [];
  const cuts = Object.fromEntries(DIMENSIONS.map(d => [d.id, 0]));
  const cut = (dim, points, level, where, why, fix) => {
    cuts[dim] += points;
    issues.push({ level, where, why, fix });
  };

  const withPic = shots.filter(s => {
    const c = clips[s.no];
    return c && (c.url || c.still);
  });
  const targetSec = (Number(project.minutes) || 5) * 60;
  const shotSec = shots.reduce((n, s) => n + (Number(project.clipSeconds && project.clipSeconds[s.no]) || Number(s.dur) || 0), 0);

  if (!shots.length) {
    const dims = {};
    for (const d of DIMENSIONS) dims[d.id] = { score: 0, note: '还没有分镜' };
    return {
      dims, total: 0, seconds: 0,
      issues: [{ level: 'fatal', where: '全片', why: '还没有分镜，成片无从评起', fix: '先在「分镜 → 成片」贴剧本、点「读懂剧本」和「拆分镜」。' }]
    };
  }

  if (!withPic.length) {
    cut('visual', 60, 'fatal', '全片', '一个镜头都还没有画面。', '先点「先出前 3 镜画面」，确认画风对了再整片出。');
  } else {
    const cover = withPic.length / shots.length;
    if (cover < 1) {
      cut('visual', Math.round((1 - cover) * 40), 'major', '画面', `${shots.length} 个镜头里只有 ${withPic.length} 个有画面，成片会断。`,
        '把缺的镜头补出来；实在出不来就删掉那几镜，别留黑屏。');
    }
  }
  if (!project.style) cut('visual', 6, 'minor', '画风', '没有指定画风，每个镜头可能各画各的。', '在项目里选一个画风，全片统一。');

  if (shotSec) {
    const ratio = shotSec / targetSec;
    if (ratio < 0.6) {
      cut('pace', 22, 'major', '时长', `当前镜头总长 ${Math.round(shotSec / 60)} 分钟，目标是 ${project.minutes} 分钟。`,
        '补几场戏或者把关键镜头的表演拉满，别靠加片头凑。');
    } else if (ratio > 1.35) {
      cut('pace', 18, 'major', '时长', `当前 ${Math.round(shotSec / 60)} 分钟，超出目标 ${project.minutes} 分钟。`,
        '删掉重复交代的镜头，优先保冲突和反转。');
    }
  }

  const lines = shots.filter(s => String(s.line || '').trim()).length;
  if (!lines) cut('dialogue', 25, 'major', '台词', '全片没有台词，配音也用不上。', '至少给关键三处写台词，否则观众只能看画面猜。');
  if (!voice) cut('dialogue', 20, 'major', '声音', '没有开配音，成片是默片。', '在④合成里勾上"自动配音"，按人物卡分男女声，免费。');
  if (!music) cut('dialogue', 8, 'minor', '声音', '没有配乐，情绪段落会发干。', '勾上"配乐"，合成时会生成一段氛围音乐。');
  if (shots.length < 6) cut('story', 10, 'minor', '全片', `只有 ${shots.length} 个镜头，故事展不开。`, '按"交代—推进—转折—收"至少补到 6 镜。');
  if (lines < 4) cut('character', 10, 'minor', '全片', `只有 ${lines} 个镜头有台词，人物立不起来。`, '给主角和对手各写两处关键台词。');
  if (!project.style) cut('original', 12, 'minor', '画风', '没有画风设定，成片没有辨识度。', '定一个画风（二维动画/三维/实拍质感），全片统一。');

  const notes = {
    theme: '成片层面不便评立意，这一维不扣分（以剧本分为准）',
    story: `${shots.length} 个镜头`,
    character: `${lines} 镜有台词`,
    dialogue: `${lines} 镜有台词 · 配音${voice ? '开' : '关'} · 配乐${music ? '开' : '关'}`,
    visual: `${withPic.length}/${shots.length} 镜有画面 · 画风 ${project.style || '未设'}`,
    pace: `镜头总长 ${Math.round(shotSec)} 秒 / 目标 ${targetSec} 秒`,
    original: `画风：${project.style || '未设'}`
  };
  const dims = {};
  for (const d of DIMENSIONS) dims[d.id] = { score: clamp(100 - Math.min(100, cuts[d.id])), note: notes[d.id] || '' };

  return { dims, total: totalOf(dims, trackId), issues: pickIssues(issues), metrics: { n: shots.length, covered: withPic.length, shotSec }, seconds: Math.round(shotSec) };
}

/* ---------------- 工具 ---------------- */

function topShare(list) {
  const map = new Map();
  for (const x of list) map.set(x, (map.get(x) || 0) + 1);
  let top = { value: '', share: 0 };
  for (const [value, c] of map) if (c / list.length > top.share) top = { value, share: c / list.length };
  return top;
}

export function totalOf(dims, trackId) {
  const w = trackById(trackId).weights;
  let sum = 0;
  let wsum = 0;
  for (const d of DIMENSIONS) {
    const s = dims[d.id] && Number(dims[d.id].score);
    if (!Number.isFinite(s)) continue;
    sum += s * (w[d.id] || 0);
    wsum += w[d.id] || 0;
  }
  return wsum ? Math.round(sum / wsum) : 0;
}

/**
 * 挑要展示的问题。
 *
 * 以前是"按级别排完取前 8 条"——问题多的时候次要项会被重要项挤光，
 * 用户明明看到报告说"4 条不足"，那 4 条里却一条 minor 都没有。
 * 现在按级别分配名额：致命不设上限（真出事必须说出来），
 * 重要 8 条、次要 4 条，保证"次要的也看得见、也能一键改"。
 */
export function pickIssues(list) {
  const rank = { fatal: 0, major: 1, minor: 2 };
  const cap = { fatal: 12, major: 8, minor: 4 };
  const used = { fatal: 0, major: 0, minor: 0 };
  const out = [];
  const sorted = list.slice().sort((a, b) => (rank[a.level] || 9) - (rank[b.level] || 9));
  for (const it of sorted) {
    const lv = rank[it.level] === undefined ? 'major' : it.level;
    if (used[lv] >= cap[lv]) continue;
    out.push(it);
    used[lv]++;
    if (out.length >= 12) break;
  }
  return out;
}

/**
 * 距离满分还差什么。
 *
 * 用户要的是"一步步改到 100 分"，那第一步得知道"分丢在哪一维、补哪一维最划算"。
 * gain = 这一维补满后总分能涨多少（缺口 × 权重），比单纯看低分更有指导性：
 * 剧情短片里叙事占 22%，叙事 70 分补满能涨 6.6；台词占 12%，台词 60 分补满只有 4.8。
 */
export function gapToFull(report, trackId = 'film') {
  const w = trackById(trackId).weights;
  const total = Number(report && report.total) || 0;
  const rows = DIMENSIONS.map(d => {
    const s = Number((report && report.dims && report.dims[d.id] && report.dims[d.id].score)) || 0;
    const gap = Math.max(0, 100 - s);
    const weight = w[d.id] || 0;
    return {
      id: d.id, name: d.name, score: s, gap, weight,
      gain: Math.round(gap * weight) / 100
    };
  });
  const order = rows.slice().sort((a, b) => b.gain - a.gain);
  return {
    total,
    gap: Math.max(0, 100 - total),
    rows: order,
    // 下一步该攻哪一维。全都满分时返回 null
    next: order.find(r => r.gap > 0) || null,
    // 全维满分才是真满分；总分 100 但某维 97 说明是四舍五入凑上来的
    perfect: order.every(r => r.gap === 0)
  };
}

/* ---------------- AI 评委 ---------------- */

const KIND_LABEL = { script: '剧本', shots: '逐镜脚本/分镜表', film: 'AI 短片' };

/**
 * 评委提示词。
 *
 * 三个关键设计，每一个都是踩过坑才加的：
 * 1. 「扣分制」写死在最前面——不写，模型会按"作文评分"的直觉给 70–85，永远不给满分，
 *    用户改到再干净也看不到 100。
 * 2. 「必须引原文」——不逼它引原文，它就会写一堆放在任何稿子上都成立的空话。
 * 3. 「这是第 N 轮改稿，不要因为改写本身扣分」——润色过的稿子被当成"改过的稿子"评价，
 *    模型会下意识觉得"还有提升空间"，于是分比原稿还低。这是用户实际遇到的问题。
 */
export function buildJudgePrompt({ kind = 'script', trackId = 'film', text = '', shots = null, targetSeconds = 0, local = null, round = 0, previous = null } = {}) {
  const track = trackById(trackId);
  const w = track.weights;
  const rubric = DIMENSIONS.map(d => `- ${d.name}（${w[d.id]}%）：${d.hint}`).join('\n');
  const anchors = [
    '100：挑不出该改的地方（这是正常结果，不是客气）',
    '92–99：可以投了，最多一两处小瑕疵',
    '84–91：有明确亮点，改 1–2 处就能投',
    '72–83：能看，但套路、平、像作业',
    '60–71：结构或台词有硬伤，观众会中途走神',
    '60 以下：还没成形'
  ].join('\n');

  const body = (kind === 'shots' || kind === 'film') && Array.isArray(shots)
    ? `【${kind === 'film' ? '成片镜头表' : '镜头表'}】\n` + shots.slice(0, 80).map(s =>
      `${s.no}. [${s.scene || ''}] ${s.size || ''}/${s.camera || ''} ${String(s.visual || '').slice(0, 40)}` +
      `${s.line ? ' 台词：' + String(s.line).slice(0, 40) : ''} (${s.dur || 0}s)`).join('\n')
    : '【作品正文】\n' + String(text || '').slice(0, 6000);

  const localHint = local && local.total
    ? `\n【规则引擎的估算（只覆盖可量化的部分，你可以不同意）】总分 ${local.total}；` +
      DIMENSIONS.map(d => `${d.name} ${local.dims[d.id] ? local.dims[d.id].score : '-'}`).join('，')
    : '';

  const roundHint = round > 1
    ? `\n【这是第 ${round} 轮改稿】用户已经按上一轮意见改过${previous && previous.total ? `（上一轮 ${previous.total} 分）` : ''}。`
      + '只评当前这一版的真实水平：改好了就给更高的分，改坏了就指出来；'
      + '不要因为"它是改过的稿子"就默认还有问题，也不要因为"改过"就加感情分。'
    : '';

  return [
    `你是「${track.name}」赛道的初评委（${track.note}）。请严格按下面的维度权重评这份${KIND_LABEL[kind] || '作品'}。`,
    '',
    '【计分方式：从 100 分往下扣】',
    '每一维都以 100 分为起点。每发现一处**确实能改**的问题，按严重度扣分：',
    '致命 25–40（结构塌了，观众看不懂）/ 重要 10–20（明显拖后腿）/ 次要 3–8（能更好，但不影响可看性）。',
    '**没有可改的地方就不要扣**，这一维就是 100。不要为了显得严格而硬扣分，也不要为了鼓励而放过真问题。',
    '',
    '【评分维度】',
    rubric,
    '',
    '【分数锚点】',
    anchors,
    '',
    '【打分纪律】',
    '1. 七个维度必须有差异，不许全给同一个数；确实看不出依据的维度给 100 并在 reason 里写"这一维没有可改之处"。',
    '2. 每条不足必须引用原文/原镜头的片段当证据，写清在第几场/第几镜。',
    '3. 每条不足都要给一个能当场动手的改法，不要写"加强人物塑造"这种空话。',
    '4. 只评这份作品，不评价作者；不要虚构没出现的情节。',
    '5. 如果这份作品确实挑不出问题，issues 给空数组 []，summary 写"无需再改"，总分给 100。',
    '',
    '【改法要能被一键应用】',
    '每条 issues 额外给一个 patch 字段，让程序直接改到稿子里（改不了就整条省略 patch，不要硬凑）：',
    kind === 'script'
      ? '- 替换正文里的一段：{"op":"replaceText","find":"原文里连续出现的 8~40 字（必须与原文逐字一致）","replace":"改好的新文字"}'
      : '- 改某一镜的字段：{"op":"setShot","no":3,"field":"line","value":"改好的完整新内容"}\n'
        + '  可用 field：dur(秒,数字) / size / camera / space / light / visual / change / line / transition',
    kind === 'film'
      ? '- 改人物卡：{"op":"setCast","name":"人物名","field":"outfit","value":"改好的完整内容"}\n'
        + '  field 可用六项定妆 age/hair/face/body/outfit/prop；要整段重写才用 look。\n'
        + '  外形问题优先改对应那一项（比如"没写外套颜色"→ outfit），别整段覆盖。'
      : '',
    '注意：patch 的 value 必须是**改好之后的完整内容**，不是"把台词压短"这种指令。',
    'find 必须能在原文里原样找到，否则这条会被丢弃。',
    targetSeconds > 0 ? `\n【目标时长】${targetSeconds} 秒，节奏和完成度按这个判。` : '',
    localHint,
    roundHint,
    '',
    body,
    '',
    '【输出】只输出一个 JSON，不要解释、不要代码块标记：',
    '{"dims":{"theme":{"score":0,"reason":"一句"},"story":{"score":0,"reason":""},"character":{"score":0,"reason":""},"dialogue":{"score":0,"reason":""},"visual":{"score":0,"reason":""},"pace":{"score":0,"reason":""},"original":{"score":0,"reason":""}},"issues":[{"level":"fatal|major|minor","where":"第2场","why":"问题（带原文证据）","fix":"具体怎么改","patch":{"op":"...","...":"..."}}],"summary":"两句话说清最该先改什么；没有要改的就写无需再改"}'
  ].filter(Boolean).join('\n');
}

/** 从模型输出里挖 JSON。模型很爱加 ```json 和前后解释，别指望它听话 */
export function parseJudge(raw, kind) {
  const obj = extractJson(raw);
  if (!obj) return null;
  const dims = {};
  let any = false;
  for (const d of DIMENSIONS) {
    const v = obj.dims && obj.dims[d.id];
    const score = Number(v && v.score);
    if (Number.isFinite(score)) any = true;
    dims[d.id] = {
      score: Number.isFinite(score) ? clamp(score) : null,
      note: String((v && (v.reason || v.note)) || '').slice(0, 120)
    };
  }
  if (!any) return null;
  const issues = Array.isArray(obj.issues)
    ? obj.issues.slice(0, 12).map(x => ({
      level: ['fatal', 'major', 'minor'].includes(x && x.level) ? x.level : 'major',
      where: String((x && x.where) || '').slice(0, 40) || '全文',
      why: String((x && (x.why || x.problem)) || '').slice(0, 220),
      fix: String((x && (x.fix || x.how)) || '').slice(0, 220),
      patch: sanitizePatch(x && x.patch, kind || 'script')
    })).filter(x => x.why)
    : [];
  return { dims, issues, summary: String(obj.summary || '').slice(0, 300) };
}

export function extractJson(raw) {
  const s = String(raw || '');
  const start = s.indexOf('{');
  const end = s.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  const slice = s.slice(start, end + 1).replace(/,\s*([}\]])/g, '$1');
  try { return JSON.parse(slice); } catch { /* 再试一次：去掉代码块里的换行 */ }
  try { return JSON.parse(slice.replace(/[\u0000-\u001f]/g, ' ')); } catch { return null; }
}

/**
 * 合并两条腿。AI 分权重更高，但本地分不会消失——
 * 模型偶尔会给一组漂亮话，规则分就是那个"至少不会离谱"的底座。
 *
 * 两边都说"没问题"时直接给 100：扣分制下 96 分以上意味着"已经没有该改的地方"，
 * 再按 0.6/0.4 算出个 97、98 反而是假精确——用户要的是"改到 100"这个明确终点。
 */
export function blend({ local, ai, trackId = 'film' } = {}) {
  const dims = {};
  for (const d of DIMENSIONS) {
    const l = local && local.dims[d.id] ? Number(local.dims[d.id].score) : null;
    const a = ai && ai.dims[d.id] && Number.isFinite(ai.dims[d.id].score) ? Number(ai.dims[d.id].score) : null;
    let score;
    if (a !== null && l !== null) score = clamp(a * 0.6 + l * 0.4);
    else if (a !== null) score = clamp(a);
    else score = clamp(l || 0);
    dims[d.id] = {
      score,
      note: (ai && ai.dims[d.id] && ai.dims[d.id].note) || (local && local.dims[d.id] && local.dims[d.id].note) || ''
    };
  }
  let total = totalOf(dims, trackId);
  const aiTotal = ai ? totalOf(ai.dims, trackId) : null;
  const localTotal = local ? Number(local.total) : null;
  const fullReady = aiTotal !== null && aiTotal >= 96 && localTotal !== null && localTotal >= 96;
  if (fullReady) total = 100;

  let issues = [];
  if (ai && ai.issues && ai.issues.length) issues = ai.issues.slice();
  if (local && local.issues) {
    for (const it of local.issues) {
      if (issues.length >= 8) break;
      const dup = issues.some(x => x.why && it.why && x.why.slice(0, 6) === it.why.slice(0, 6));
      if (!dup) issues.push(it);
    }
  }
  return {
    dims, total, issues: pickIssues(issues),
    grade: gradeOf(total),
    summary: (ai && ai.summary) || '',
    source: ai ? 'blend' : 'local',
    fullReady,
    aiTotal, localTotal
  };
}

/* ---------------- 抽帧看画面 ---------------- */

export function buildVisionPrompt({ trackId = 'film', title = '' } = {}) {
  const track = trackById(trackId);
  return [
    `你是短片摄影指导，正在看《${title || '未命名'}》的 ${'{N}'} 张关键帧（${track.name}赛道）。`,
    '只评画面，不评剧情。按这四项看：',
    '1. 构图：主体是否明确，视线/三分/前景有没有安排；',
    '2. 光线与色彩：有没有光源逻辑，色调是否统一；',
    '3. 人物与场景一致性：同一人物在不同帧里像不像同一个人，服化道有没有跳；',
    '4. 画面叙事：不看台词，单看这几帧能不能猜出发生了什么。',
    '',
    '从 100 分往下扣：每发现一处确实该改的构图/光线/一致性问题，按严重度扣 5–25 分；没有可改之处就是 100。',
    '给 3 条能当场改的具体建议（比如"第2帧主体贴左边框，把机位右移半步"）。',
    '只输出 JSON：{"visual":{"score":0,"reason":"一句"},"issues":[{"level":"major","where":"第2帧","why":"","fix":""}]}'
  ].join('\n');
}

export function parseVision(raw) {
  const obj = extractJson(raw);
  if (!obj || !obj.visual) return null;
  const score = Number(obj.visual.score);
  if (!Number.isFinite(score)) return null;
  const issues = Array.isArray(obj.issues)
    ? obj.issues.slice(0, 4).map(x => ({
      level: ['fatal', 'major', 'minor'].includes(x && x.level) ? x.level : 'major',
      where: String((x && x.where) || '画面').slice(0, 40),
      why: String((x && x.why) || '').slice(0, 200),
      fix: String((x && x.fix) || '').slice(0, 200)
    })).filter(x => x.why)
    : [];
  return { score: clamp(score), note: String(obj.visual.reason || '').slice(0, 120), issues };
}

/** 把画面分并进报告：只动 visual 这一维，再按权重重算总分 */
export function applyVision(report, vision, trackId = 'film') {
  if (!vision) return report;
  const out = { ...report, dims: { ...report.dims } };
  const old = out.dims.visual || { score: 70, note: '' };
  /*
   * 视觉评委没说有问题时不要把分往下拉。
   * 以前一律按 0.5 混合：文稿那边 100 分，画面给 96、没提任何意见，
   * 算出来 98——用户看着"还差 2 分"，却一条改法都没有，白折腾。
   * 扣分制下"没挑出毛病"就是满分，这里必须跟着这个口径走。
   */
  const noComplaint = !(vision.issues && vision.issues.length) && Number(vision.score) >= 95;
  out.dims.visual = {
    score: noComplaint
      ? clamp(Math.max(Number(old.score) || 0, Number(vision.score) || 0))
      : clamp(Number(old.score) * 0.5 + vision.score * 0.5),
    note: [vision.note, old.note].filter(Boolean).join(' · ')
  };
  out.issues = pickIssues([...(vision.issues || []), ...(out.issues || [])]);
  out.total = totalOf(out.dims, trackId);
  out.grade = gradeOf(out.total);
  out.withVision = true;
  return out;
}

/* ---------------- 版本对比 ---------------- */

/**
 * 分数掉了，是改坏了，还是评分波动？
 *
 * 用户原话："为什么润色过的剧本，AI 评分反而更低了。"
 * 光给"上次 82 / 这次 78"回答不了这个问题，得指出**具体是哪一处变了**。
 * 规则分是确定性的、能解释的，所以拿它的指标做证据：
 * 场次头没了、AI 味词变多、台词变长、动作变虚——每一条都能落回原文。
 */
export function explainDrop(prev, next) {
  const a = (prev && prev.metrics) || null;
  const b = (next && next.metrics) || null;
  const out = [];
  if (!a || !b) return out;
  const num = v => (Number.isFinite(Number(v)) ? Number(v) : null);
  const pa = num(a.scenes), pb = num(b.scenes);
  if (pa > 0 && pb === 0) {
    out.push('场次头从 ' + pa + ' 场变成 0 场：润色可能把「场1 内景 宿舍 日」这种行改掉了，或者改成了程序认不出的写法');
  }
  if (num(b.aiHits) > num(a.aiHits)) {
    out.push(`AI 味词从 ${a.aiHits} 个增到 ${b.aiHits} 个（仿佛 / 不禁 / 缓缓 / 一丝 这类）`);
  }
  if (num(b.avgLine) > num(a.avgLine) + 4) {
    out.push(`平均台词从 ${a.avgLine} 字涨到 ${b.avgLine} 字，一口气说不完`);
  }
  if (num(a.perKChars) > 0 && num(b.perKChars) < num(a.perKChars) * 0.7) {
    out.push(`动作密度从 ${Math.round(a.perKChars)}/千字掉到 ${Math.round(b.perKChars)}/千字：叙述变虚，画面跟着变少`);
  }
  if (num(b.lightHits) < num(a.lightHits)) {
    out.push(`光影/环境词从 ${a.lightHits} 处减到 ${b.lightHits} 处`);
  }
  if (num(b.clicheHits) > num(a.clicheHits)) {
    out.push(`陈词从 ${a.clicheHits} 处增到 ${b.clicheHits} 处`);
  }
  if (b.endsOnAction === false && a.endsOnAction === true) {
    out.push('结尾从动作变成了情绪总结，收得软了');
  }
  if (num(b.dialogueLines) < num(a.dialogueLines)) {
    out.push(`台词行从 ${a.dialogueLines} 句变成 ${b.dialogueLines} 句：可能被合并了，也可能格式变了导致识别不到`);
  }
  return out;
}

/**
 * 跟上一版比，哪一维涨了、哪一维掉了。
 *
 * 有两类原因必须分开说：
 * 1. 真的改坏了（格式没了、台词变长、AI 味变重）——要明确指出是哪一维
 * 2. 评分波动（同一份稿子换个时间评，差 3–5 分很正常）——不能骗用户"你在退步"
 * 噪声带按 ±4 分算。
 */
export function diffReports(prev, next, trackId = 'film') {
  if (!prev || !next) return null;
  const band = 4;
  const rows = DIMENSIONS.map(d => {
    const a = Number((prev.dims && prev.dims[d.id] && prev.dims[d.id].score)) || 0;
    const b = Number((next.dims && next.dims[d.id] && next.dims[d.id].score)) || 0;
    const delta = b - a;
    return {
      id: d.id, name: d.name, before: a, after: b, delta,
      // 噪声以内不算涨跌，只算"基本没动"
      tone: Math.abs(delta) <= band ? 'flat' : delta > 0 ? 'up' : 'down'
    };
  });
  const totalBefore = Number(prev.total) || 0;
  const totalAfter = Number(next.total) || 0;
  const totalDelta = totalAfter - totalBefore;
  return {
    before: totalBefore,
    after: totalAfter,
    delta: totalDelta,
    rows,
    // 掉得最多的那一维：面板上直接点名，别让用户自己找
    worst: rows.filter(r => r.tone === 'down').sort((x, y) => x.delta - y.delta)[0] || null,
    best: rows.filter(r => r.tone === 'up').sort((x, y) => y.delta - x.delta)[0] || null,
    noise: Math.abs(totalDelta) <= band,
    prevAt: prev.at || 0,
    prevSource: prev.source || ''
  };
}

/* ---------------- 导出 ---------------- */

export function reportText(report, { title = '', kind = '', diff = null } = {}) {
  const t = trackById(report.track);
  const lines = [
    `《${title || report.title || '未命名'}》· ${KIND_LABEL[kind] || ''}评分`,
    `赛道：${t.name}（${t.note}）`,
    `总分：${report.total} ${report.grade.letter} —— ${report.grade.label}`,
    report.source === 'local' ? '（离线规则分：没配 Key 或模型没回，按可量化的部分算）' : '（AI 评委 + 规则引擎）',
    ''
  ];
  if (diff) {
    lines.push(`【跟上次比】${diff.before} → ${diff.after}（${diff.delta >= 0 ? '+' : ''}${diff.delta}）`);
    if (diff.noise) lines.push('  变化在评分波动范围内（±4 分），不算退步。');
    if (diff.worst) lines.push(`  掉得最多：${diff.worst.name} ${diff.worst.before} → ${diff.worst.after}（${diff.worst.delta}）`);
    lines.push('');
  }
  lines.push('【分项】');
  for (const d of DIMENSIONS) {
    const v = report.dims[d.id] || {};
    lines.push(`${d.name.padEnd(6, '　')} ${String(v.score ?? '-').padStart(3)}  ${v.note || ''}`);
  }
  if (report.issues && report.issues.length) {
    lines.push('', '【要改的地方】');
    report.issues.forEach((it, i) => {
      lines.push(`${i + 1}. [${it.level === 'fatal' ? '致命' : it.level === 'major' ? '重要' : '次要'}] ${it.where}｜${it.why}`);
      lines.push(`   改法：${it.fix}`);
    });
  } else {
    lines.push('', '【要改的地方】没挑出来。');
  }
  if (report.summary) lines.push('', '【评委一句话】' + report.summary);
  return lines.join('\n');
}

/** 把不足压成一段能直接喂给「润色」的要求 */
export function fixBrief(report) {
  const list = (report.issues || []).slice(0, 4);
  if (!list.length) return '';
  return [
    '按下面的意见改这一稿，情节走向和人物关系不变，只改写法：',
    ...list.map((it, i) => `${i + 1}. ${it.where}：${it.why} → ${it.fix}`)
  ].join('\n');
}
