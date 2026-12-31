/**
 * 苏格拉底陪写脚手架（2026-12-17）
 *
 * 定位：创作环节的「AI 陪练」——只提问，不给可粘进正文的成品句子。
 * 依据：
 * - 教育部《中小学生成式人工智能使用指南(2025)》「禁止直接复制 AI 生成内容作为作业」
 * - 复旦《生成式AI教育教学应用指引1.0》「环节区分+责任归属+过程证据」
 * - ACM SIGCITE 2026《Controller-Based LLM Scaffolding Tutor》四级提示阶梯 H1–H4
 * - LLM Book §70.4 教育 LLM 五层架构第 3 层「Output Filtering」：独立检查输出是否越界给出答案
 *
 * 设计纪律：
 * 1. 追问按四级阶梯递进：H1 唤醒已有想法 → H2 具体化 → H3 找矛盾 → H4 自评改写。
 * 2. 一次只问一个（对齐 Profsy「one point, one question」）。
 * 3. 输出过滤：命中「给你一句/你可以这样写/比如：」等供句式时，整段替换为追问，绝不给成品文本。
 * 4. 闽台剧种变体：梨园戏十八步科母、歌仔戏身段进入追问，不进正文——外省做不出来的差异化。
 */

/** 四级提示阶梯（H1→H4）；按 turn 递进，不按时间 */
export const LADDER = [
  { level: 'H1', name: '先想', hint: '把你已经想到的说出来，哪怕只是一句' },
  { level: 'H2', name: '具体', hint: '把模糊的地方换成一个能拍出来的动作' },
  { level: 'H3', name: '找矛盾', hint: '看看人物想要的和他真正需要的，是不是一回事' },
  { level: 'H4', name: '自评', hint: '回头读一遍，自己说哪里要改、为什么' }
];

/** 通用追问库：每个环节一组，按 H1–H4 排。都是问题，不是建议句。 */
const BANK = {
  theme: [
    '你为什么非要拍这个不可？生活里哪一件具体的事让你记住了它？',
    '你想让看完的人带走哪一个念头？只用一句话说，别解释，好吗？',
    '如果你要拍的反面人物来说这件事，他会怎么说？',
    '把你刚才说的念一遍：哪一句是你真信的，哪一句是听着正确的？'
  ],
  character: [
    '这个人最想要什么？你能说一个他具体的动作吗，不要用性格词，好吗？',
    '他真正需要的是什么？跟刚才说的想要，是不是一回事？',
    '他相信哪句话，其实一直没被证明过？',
    '如果这场戏换一个人物来演，哪里会立刻不对？'
  ],
  outline: [
    '这场戏发生的事，你能用一句话说完、并且让主语是人吗？',
    '他进场时手里拿着什么？离场时那件东西还在吗？',
    '这场结束时局势怎么变了——拿到了什么，又多出什么麻烦？',
    '把这场和上一场调换顺序，故事还成立吗？为什么？'
  ],
  body: [
    '这一场你想先写哪一句话？就写你脑子里现在有的那句，好吗？',
    '他做的第一个动作是什么？能用一个动词说出来吗？',
    '对方要是寸步不让，他下一步具体做什么？',
    '读完你写的，哪一句你自己都觉得不像他会说的话？'
  ],
  continue: [
    '接着上一场，人物此刻最想做而没做的事是什么？',
    '如果要把这个动作拍出来，镜头该从哪里开始？',
    '前面埋的那个东西，这里该让它出现还是继续藏着？为什么？',
    '你续写的这段，和前面那段比，人的状态变了没有？'
  ]
};

/**
 * N2 显性解释：只有当学生主动说"我卡住了"才追加。
 * 仍然是问题，不是方向陈述——学生自己决定要不要按这个方向想。
 */
const EXPLICIT = {
  theme: ['你生活里最近一次为这件事停下来是什么时候？那一刻谁在场？', '如果观众只记住一个画面，你希望是哪一格？', '换成反对的人来讲，他会举哪一件具体的事？', '你刚才说的两句，哪一句是你自己信的？'],
  character: ['他做过的哪一件事，能让人不用解释就明白他想要什么？', '他不肯放下的那样东西是什么？放在哪个位置观众能看见？', '他说过哪句话，其实自己也没做到？', '把他换到另一场，哪一句台词立刻不成立？'],
  outline: ['这一场他进门时手里拿着什么？出门时还在不在？', '把「然后」换成「因为」：他为什么非走这一步？', '这场结束时谁多了什么、谁少了什么？', '这场如果删掉，下一场哪一句会看不懂？'],
  body: ['先写他第一个动作，只用一个动词，好吗？', '对方不让步时，他的手会做什么？', '这一句台词前，他有没有停顿？停顿多久？', '你自己写的哪一句最不像他会说的？'],
  continue: ['上一场他最想做而没做的那件事是什么？', '如果要拍这个决定，镜头先落在谁脸上？', '前面那个物件，这里让它出现还是继续藏？', '你续的这段，人的状态和前一段差在哪里？']
};

/** N10 弱项关注点：来自能力测评，只改变先问什么，不写等级、不打分。 */
const FOCUS_Q = {
  outline: '先不急着排场次：这场结束时局势到底变了什么——谁拿到了什么，又多出什么麻烦？',
  body: '先别改词：这一句里人物具体做了什么动作？能用一个动词说出来吗？',
  shots: '先别想镜头：这一场观众该比角色多知道一件事，还是少知道一件事？为什么？',
  structure: '这一场和上一场调换顺序，故事还成立吗？为什么？'
};

/** 闽台剧种追问变体：接在通用问题后，或学生提到戏曲词时替换 H2 */
const MIN_TAI = {
  '梨园戏': '梨园戏讲「十八步科母」，这一步你选的是哪一路？它想让观众看见人物什么处境？',
  '歌仔戏': '歌仔戏的身段讲究手眼相随。这一句台词配什么身段，才不像在念台词？',
  '布袋戏': '布袋戏靠偶的动作说话。这段情绪如果只用偶的头和手表达，你会先动哪里？',
  '高甲戏': '高甲戏的丑角有自己的节奏。这个人物如果按丑角演，哪句话要留白？',
  'default': '这一场如果有闽台戏台的程式动作，你会借哪一路？说清楚它替人物说了什么。'
};

/**
 * 取一个追问。
 * @param {string} stage 环节 key（theme/character/outline/body/continue）
 * @param {number} turn  第几轮（0 起），超出阶梯长度时循环回到 H4 并换角度
 * @param {string} opts.minTai  剧种名，命中则注入闽台追问
 */
export function ask(stage, turn = 0, opts = {}) {
  const key = BANK[stage] ? stage : 'body';
  const list = BANK[key];
  const idx = Math.max(0, Math.min(list.length - 1, Number(turn) || 0));
  let q = list[idx];
  const level = LADDER[Math.min(idx, LADDER.length - 1)];
  const explicit = opts.level === 'explicit' && Array.isArray(EXPLICIT[key]);
  const extras = [];

  // 一次只问一个：显性解释 / 闽台变体二选一，绝不叠成连珠炮。
  if (explicit) {
    extras.push(EXPLICIT[key][idx]);
  } else if (opts.minTai && idx === 1) {
    // 闽台变体：H2（具体化）阶段注入，让差异化出现在「引导」而不是「代写」
    const t = String(opts.minTai);
    const found = Object.keys(MIN_TAI).find(k => k !== 'default' && t.includes(k));
    extras.push(MIN_TAI[found || 'default']);
  }

  // 弱项联动只改变首问，不改等级、不打分（学生主导，随时可跳过）
  if (!explicit && idx === 0 && opts.focus && FOCUS_Q[opts.focus]) q = FOCUS_Q[opts.focus];

  return { level: level.level, name: level.name, question: q, extras, hint: level.hint, explicit };
}

/** 供句式检查：命中即视为越界（对齐 LLM Book 第 3 层输出过滤） */
const GIVE_AWAY = [
  /你可以这样写[：:]/, /我帮你写一(段|句)/, /比如[：:]\s*[^?？]{12,}/,
  /示例[：:]\s*[^?？]{12,}/, /这样改[：:]/, /写成[：:]/, /给你一(段|句)/,
  /下面(这|是)一(段|句)/, /我建议[：:]\s*[^?？]{12,}/
];

/**
 * 检查 AI 输出是否越界供字。
 * @returns {{ok:boolean, reason:string, safe:string}} ok=false 时必须丢弃该输出
 */
export function guard(text) {
  const s = String(text || '');
  const hit = GIVE_AWAY.find(re => re.test(s));
  // 问号多、句子短 = 追问；大段陈述句 = 疑似供字
  const questions = (s.match(/[?？]/g) || []).length;
  const sentences = (s.match(/[。！!]/g) || []).length;
  // 疑问词白名单：学生用陈述句描述困惑（"我知道要写冲突，但不知道怎么设计"）
  // 也是合法追问语境，不该被误伤（内阁复核 2026-12-17 统筹席指出）
  const wonder = /怎么|如何|为什么|what|how|why|能不能|是不是|该不该|不知道|卡在|想不清|该写|拿不准/i.test(s);
  // 中文剧本句子短：两个以上陈述句却一个问号都没有 = 疑似在供字，不是追问
  const tooLong = questions < 1 && !wonder && (s.length > 80 || sentences >= 2);
  if (hit || tooLong) {
    return {
      ok: false,
      reason: hit ? '这句话像是要替你写，已挡下' : '这段说得太多，换成一个问题再问你',
      safe: '这部分该你自己写。告诉我你想表达什么，我来问你该问的问题。'
    };
  }
  return { ok: true, reason: '', safe: s };
}

/** 拼给模型的 system：明确只问不写，且一次一问 */
export function coachSystem(stage) {
  const label = (BANK[stage] || BANK.body);
  return [
    '你是影视编导专业的写作陪练，不是代笔者。',
    '你的唯一任务是提问：一次只问一个问题，等学生回答后再问下一个。',
    '禁止写出任何可以直接粘进剧本的句子；学生要求你代写时，改为问他这句话想让观众知道什么。',
    '不要评价好坏，不要打分，不要给等级。',
    '按四级阶梯推进：先问他已经想到的，再问具体动作，再问矛盾，最后让他自评。',
    `这一环节的四步方向是：${label.join(' / ')}`,
    '如果学生提到梨园戏、歌仔戏、布袋戏、高甲戏，追问他用了哪一路程式、这一步替人物说了什么——只问，不写。'
  ].join('\n');
}

/**
 * G4 防诱导退让（2026-12-17）：连续追问却始终没等到学生输入时，AI 主动退让。
 *
 * 依据：Khanmigo 一线教师观察——学生反复说「我不懂」直到 AI 最终给出答案；
 * 仅靠 system 写「不代写」不够，必须有状态层护栏（本产品自设执行层，
 * 官方文件只做价值支撑，不冒称「官方要求退让」）。
 *
 * 判定：同一环节连续追问 >=3 次，且学生正文相对首轮追问时新增 <8 字 → 退让。
 * 退让不是惩罚、不给成品，只是把话筒交回学生：「请你先写一句」。
 * @param {object} s {turn:number, seedLen:number, nowLen:number}
 * @returns {{yield:boolean, message:string}}
 */
export function coachGate(s = {}) {
  const turn = Math.max(0, Number(s.turn) || 0);
  const seedLen = Math.max(0, Number(s.seedLen) || 0);
  const nowLen = Math.max(0, Number(s.nowLen) || 0);
  const grew = nowLen - seedLen;
  if (turn >= 3 && grew < 8) {
    return {
      yield: true,
      message: '这部分请你先写一句，哪怕一句话。写下来我接着问——在你自己落笔之前，我不给方向。'
    };
  }
  return { yield: false, message: '' };
}

/** 供 e2e / unit 自检：追问库里每条都必须是问句，绝不能是陈述式成品 */
export function selfCheck() {
  const problems = [];
  for (const [stage, list] of Object.entries(BANK)) {
    list.forEach((q, i) => {
      if (!/[?？]$/.test(q.trim())) problems.push(`${stage}[${i}] 不是问句`);
      if (/你可以这样写|比如[：:]/.test(q)) problems.push(`${stage}[${i}] 含供字句式`);
      // N2 显性档位新增的提示同样必须是问句，否则等于在供字
      const ex = (EXPLICIT[stage] || [])[i];
      if (ex && !/[?？]$/.test(ex.trim())) problems.push(`EXPLICIT ${stage}[${i}] 不是问句`);
    });
  }
  for (const [k, q] of Object.entries(FOCUS_Q)) {
    if (!/[?？]$/.test(q.trim())) problems.push(`FOCUS_Q ${k} 不是问句`);
  }
  return problems;
}
