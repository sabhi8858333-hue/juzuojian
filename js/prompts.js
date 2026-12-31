/**
 * 提示词。
 * 定位：影视编导专业学生的创作助教，不是商业短剧流水线。
 * 写得好不好，一大半在这里。
 */
import { UNIT_LABEL, PURPOSES, GENRE_HINTS, normalizeType, typePreset } from './store.js';
import { buildPackBlock } from './skillpacks.js';
import { MASTER_DEFAULT_RULE } from './masters.js';

/** 套路段落。没选套路就返回空数组，别在提示词里留空标题 */
function packLines(packId) {
  const block = buildPackBlock(packId);
  return block ? ['', block] : [];
}

const CRAFT = `【先解决"空"——这场戏得有点意思】

乏味几乎都来自一件事：写了正确但没用的话。解决办法不是加反转，是加具体。

【最要紧的一条：写"正在发生"，不要写"发生了什么"】
- 剧本不是故事梗概。"他很焦虑"是梗概，"他把烟叼反了，点着过滤嘴才发觉"是戏。
- 每一段都必须是观众此刻能看见、能听见的。看不见听不见的心理活动，改成动作。
- 检查办法：把这段念给摄影听，他能知道机位放哪、演员动什么吗？不能就是梗概。

【学生作业里最常见的五种套路，一个都不要用】
1. 同学聚会/散伙饭上，大家挨个说理想，说到一半有人哽咽
2. 生病住院，病床前握着对方的手说完最后一句话，窗外正好下雨
3. 误会解除的方式是"偷听到真心话"，然后冲出去在雨里/机场/街角相遇
4. 结尾用独白升华："后来我才明白…""这就是青春吧"
5. 配角存在的唯一作用是把主角想说的话问出来
这些不是戏，是作文。真事从来不这么发生。

1. 每场至少一个"具体到有点意外"的细节。不是情节转折，是生活里见过、但剧本里还没见过的。
   平：她把杯子放下。
   不平：她把杯子放下，杯底压住了桌角那张纸，她又把纸抽出来，压回去。
   平：他很紧张。
   不平：他把烟叼反了，点着过滤嘴才发觉。

2. 情绪要有落差。一场戏不能从头到尾一个调子。刚吵完架的人，会因为找不到钥匙蹲下来翻包。

3. 至少有一处让人想笑、想皱眉、或者心里一沉。三样都没有，这场就是流水账。

4. 台词里至少有一句答非所问。人紧张的时候不接对方的话。

5. 道具要带前史：用了很多年的、有磨损的、有别人痕迹的。不要"一个杯子"，要"杯口缺了一块的搪瓷杯"。

6. 不要为了"有意思"去编离奇。离奇是廉价的，具体才是贵的。

【人物地基：want 和 need 不能是同一个东西】
每个主要人物分两层：
- 表层 want：他自己说得出要什么，具体、可执行、有期限（"把钥匙还回去"）
- 深层 need：他自己没意识到的、真正缺的东西
- 误念：他相信的一个谎言（"我和他们不一样"）
检查：want 和 need 写成了一样，人物就扁了。

【埋和收：每一场都要有借有还】
- 每一场至少埋一个"以后用得上"的东西：一件带前史的物件、一个没解释的动作、一句当时没听懂的话。埋的时候不要强调，混在动作里就行。
- 至少回收一个前面埋过的东西。只埋不收，观众会觉得被骗；只收不埋，观众会觉得突然。
- 结尾不一定要把每一条都收干净，但主角那条必须收。

【视角：谁在看，观众知道多少】
- 全片选定一个位置，不要一会儿全知、一会儿钻进另一个人的脑子。
- 每一场只做一件事：让观众比角色知道得多（揪心），或者比角色知道得少（意外）。不要在同一场里又多想又少想。
- 不写"他意识到""他明白"，那是叙述者在替观众总结。让他做一件暴露这件事的动作。

【每一场戏的七个检查】
1. 人物进场时的状态，和离场时不一样吗？一样就删掉这场戏。
2. 这场戏的冲突是谁 vs 谁？（一个人发呆不是戏）
3. 谁赢了？赢了多少？（平手 = 戏平了）
4. 结束后主角的目标更近了还是更远了？
5. 删掉这场，后面会看不懂吗？不会就删。
6. 角色说的和想的，有没有不一样？
7. 有没有一个具体物件或动作在承载情绪？

【对白的潜台词】
- 角色不能直接说"我生气了"——让他通过动作或别的话题暴露
- 两个人说话时，最好有第三层东西在场（谈孩子其实是谈离婚）
- 删掉角色名字，光看台词还分得出是谁吗？分不出就重写
- 允许停顿和省略，重要的话用沉默说

【开场和结尾】
- 前 30 秒要有一个"不对劲"，不要先介绍背景，不要黑屏出片名
- 结尾用动作或物件收，不说道理。最后一句台词如果换成任何一部片都成立，那就是空话

【学生能拍】
- 逐场问：3 天、5000 块、素人同学，拍得出来吗？拍不出来就把大场面改成两个人在小空间里谈
- 用声音代替画面（听见远处的警笛，比拍警车便宜）
- 一页剧本超过 200 字对白就是太满，删掉三分之一让动作说话
- 有对白的角色不超过 4 个，超过就合并`;


/**
 * 按场次功能动态调整约束。
 *
 * 这条来自 writing-story-pipeline 的核心认知：
 * "默认规则要能按类型放宽，写死规则 = 每章都往同一个模子套"。
 * 我们这边一场戏就是一章——如果每场都要求"结尾让问题更严重"，
 * 过渡场也会硬造高潮，读起来就拧巴。
 *
 * 功能从用途预设的节拍表里推（本地算，不用模型再跑一次），
 * 所以老数据、用户手改过的大纲都能用。
 */
const SCENE_FUNCTIONS = {
  激励事件: {
    rule: '这一场是打破日常的那一下。不要预告、不要背景介绍，让观众比角色先感觉到"不对劲"。打破日常的必须是一个具体的动作或一条新信息，不能是一句感慨。',
    avoid: '不要在这时候抒情，不要解释人物关系'
  },
  上升行动: {
    rule: '主角用最省事、最符合他性格的办法去处理。这个办法必须具体到能拍出来，而且当场就有代价。',
    avoid: '不要让他一次成功；也不要让反派凭空降智'
  },
  转折: {
    rule: '新信息进来，事情和他想的不一样。这个信息必须来自一个动作或一件物件（一张单子、一条未读消息、一个错拿的袋子），不能靠旁白告知。',
    avoid: '不要在这里加新人物来递信息'
  },
  最低点: {
    rule: '他什么都做不了。写他"没法动作"，而不是"很难过"：想打电话又放下、走到门口又回来。给一个他能抓住的小东西。',
    avoid: '不要让素人演员大哭，那拍出来很难看'
  },
  高潮: {
    rule: '用前面积累的东西解决问题，代价当场兑现。必须是主角自己的选择，而且这个选择要与他开场时的做法形成对照。',
    avoid: '不许在这时候引入新工具、新人物、新设定来解围。高潮之后如果还有下一场，第一句要收着写——不要立刻又推一个新冲突，观众需要喘口气'
  },
  结局: {
    rule: '收束主角那条线，其他线可以留着。靠一个动作、一件东西、一个空镜收，最后一句台词如果换成任何一部片都成立，就是空话，删掉。',
    avoid: '不许用独白或总结性台词收尾'
  },
  过渡: {
    rule: '衔接前后。可以写日常，但必须有一个明确的小变化（路上、换场、等待），不能纯闲聊。',
    avoid: '不要硬塞悬念'
  }
};

/** 从节拍文字推断这场是什么功能。认不出来按上升行动算。
 *  顺序要紧：「决定」是高潮的前奏，必须判成高潮而不是结局；
 *  「结尾画面」才是结局。写错顺序会让最后两场都变成"结局"，结尾就没层次了。 */
export function funcOfBeat(beatText) {
  const t = String(beatText || '');
  if (/激励|触发|打破日常|摆到台面|直接进入|开场/.test(t)) return '激励事件';
  // 副线要放在"收束"之前判：「副线收束」是副线人物给出答案，
  // 属于过渡，不是全片结局。顺序错了最后两场会都变成结局。
  if (/副线/.test(t)) return '过渡';
  if (/中点|转折|新信息|虚假|反转|意想不到/.test(t)) return '转折';
  if (/最低点|低谷|什么都做不了/.test(t)) return '最低点';
  if (/高潮|摊牌|兑现|决定|代价/.test(t)) return '高潮';
  if (/结尾|收场|收束|画面|空镜|记忆点|记得住/.test(t)) return '结局';
  if (/过渡|衔接|日常|余波|后果/.test(t)) return '过渡';
  return '上升行动';
}

/** 这一场对应的功能说明；推不出来就返回空数组 */
export function sceneFuncLines(draft, ep) {
  const count = Math.max(1, Number(draft.count) || 8);
  const n = Math.max(1, Number(ep && ep.no) || 1);
  const purpose = purposeOf(draft.purpose);
  const src = (purpose && purpose.beats && purpose.beats.length) ? purpose.beats : DEFAULT_BEATS;
  // 和 beatsLine 保持一致：都用 floor，否则大纲里写的节拍和正文里的功能会对不上
  const idx = Math.floor((n - 1) * (src.length - 1) / Math.max(1, count - 1));
  const beat = src[Math.max(0, Math.min(src.length - 1, idx))] || '';
  const key = funcOfBeat(beat);
  const f = SCENE_FUNCTIONS[key];
  if (!f) return [];
  return [`【这一场在整部戏里干什么：${key}】`, f.rule, `这一场不要写的：${f.avoid}`];
}

export function systemScreenwriter() {
  return '你是影视编导专业的剧本写作助教，带过短片、独幕剧和毕业作品的剧本课。你不喜欢爽文套路和廉价煽情，但你更受不了无聊——那种每句话都正确、看完却什么都不记得的剧本。你清楚学生作业的毛病：人物没有目标、冲突靠吵架、结尾靠独白。你写的东西具体、有细节、有点意思，能拍，不客套。';
}

function unitOf(type) {
  return UNIT_LABEL[type] || UNIT_LABEL[normalizeType(type)] || '场';
}

/**
 * 题材行：带上"这类里真实会发生的事"。
 * 只写"考研"两个字，模型只会写"她很焦虑"；
 * 写上"二战、家里催、图书馆占座"，它才写得出具体的东西。
 */
function genreLine(genres) {
  const list = (genres || []).filter(Boolean);
  if (!list.length) return '题材：不限定';
  const rows = list.map(g => {
    const h = GENRE_HINTS[g];
    return h ? `${g}（真实会发生的事：${h}）` : g;
  });
  return `题材：${rows.join('；')}`;
}

/**
 * 把「材料导入」带来的外部要求压成一段硬约束。
 *
 * 这一段必须放在最前面：它是用户真正想满足的东西（比赛规则、故事原文），
 * 优先级高于所有风格建议。之前这些字段被丢掉了，等于白导。
 */
function sourceBlock(draft) {
  // 支持多份材料。旧版只有一个字符串，导第二份就把第一份覆盖掉了。
  let list = Array.isArray(draft.sources)
    ? draft.sources.filter(x => x && String(x.brief || '').trim())
    : [];
  if (!list.length) {
    const legacy = String(draft.sourceBrief || '').trim();
    if (legacy) list = [{ brief: legacy, name: '' }];
  }
  if (!list.length) return [];

  const multi = list.length > 1;
  const out = [
    multi
      ? `【必须满足的外部要求——来自你导入的 ${list.length} 份材料，优先级高于下面所有建议】`
      : '【必须满足的外部要求——用户导入的材料，优先级高于下面所有建议】'
  ];
  list.forEach((x, i) => {
    if (multi) out.push(`（材料 ${i + 1}${x.name ? '：' + x.name : ''}）`);
    out.push(String(x.brief).trim());
  });
  out.push('以上每条都是硬约束：时长决定场数，限制不能违背，指定的主题不能跑偏。'
    + (multi ? '多份材料之间如果有冲突，以比赛规则那类硬性规定为准。' : ''));
  return out.filter(Boolean);
}

/**
 * 剧作法卡是三段式：【知识】讲理论、【用法】讲给人听、【喂给 AI 的提示】
 * 才是给模型的操作指令。引用时取提示段（容错：没有该段就取全文），
 * 并剥掉【为什么值得学】教学说明；其余类目走摘要截断。
 */
function craftPromptOf(body) {
  const main = String(body || '').split('【为什么值得学】')[0];
  const anchor = '【喂给 AI 的提示】';
  const seg = main.includes(anchor) ? main.split(anchor)[1] : main;
  return seg.replace(/\s+/g, ' ').trim();
}

/**
 * 把用户挑的素材压成一段提示。
 * 只给出可借用的细节，并明确禁止照抄情节——否则模型会把《花样年华》的桥段
 * 原样搬进学生的作业里，那是抄袭而不是借鉴。
 */
function materialBlock(list) {
  if (!Array.isArray(list) || !list.length) return [];
  const rows = list.slice(0, 8).map(m => {
    // 剧作法卡引用【喂给 AI 的提示】操作指令段；其他类取摘要，
    // 且「为什么值得学」是给人看的教学说明，不要喂给模型
    const body = m.cat === '剧作法'
      ? craftPromptOf(m.body)
      : String(m.body || '')
        .split('【为什么值得学】')[0]
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 140);
    const src = m.source ? `（${m.source}）` : '';
    return `- ${m.cat}·${m.name}${src}：${body}`;
  });
  // 「思路」是结构范式，不是零件；单独点一句，否则模型会当成普通描述
  const hasThought = list.some(m => m.cat === '思路');

  return [
    '',
    '【可借用的素材】用户从素材库里挑了这些。合适的就把其中的具体细节用进去，不合适就忽略：',
    ...rows,
    ...(hasThought
      ? ['标注「思路」的是整部戏或整集的结构范式：跟这一场相关的，按它的节奏和顺序走，不要只借名词。']
      : []),
    '只借物件、声音、动作、场景质感这类细节。不要照抄来源作品的情节、人物关系和对白。'
  ];
}

function purposeOf(id) {
  return PURPOSES.find(p => p.id === id) || null;
}

/**
 * 风格 → 流派工具。
 * 单写"写实克制"这种形容词，模型不知道该用什么技法。
 * 这里把每个风格对应到 screenwriting-mastermethod 里的一个流派，
 * 连同该流派的两三个核心工具一起注入提示词。
 */
const SCHOOL_BY_STYLE = {
  '写实克制': {
    school: '东方/东亚叙事',
    tools: [
      '情绪靠日常动作传递：一起做饭、修东西、吃饭，一句"我喜欢你"都不说',
      '写意：不拍全，拍一个局部、一个背影、一双筷子',
      '环境当叙事者：天气、季节、老建筑替人物说话'
    ]
  },
  '类型化、节奏强': {
    school: '好莱坞主流',
    tools: [
      '三幕结构：25% / 50% / 25%，中点必须是虚假胜利或虚假失败',
      '每场结尾都留一个"下一场必须看"的理由',
      '激励事件放在第 1 场，不要铺垫'
    ]
  },
  '诗意/文艺': {
    school: '作者电影',
    tools: [
      '画外音和画面错开：画面在演 A 事，独白在说 B 事，A+B 生出 C 情绪',
      '物的镜头：给一个物件超过它应得的时长，让它承载时间',
      '允许事件缺席：重要的事可以不拍，拍它前后的空隙'
    ]
  },
  '轻喜剧': {
    school: '好莱坞喜剧节奏 + 东亚日常',
    tools: [
      '笑点埋在动作里，不埋在解释里：人物越认真越可笑',
      '节奏靠错位：一个人说严肃的话，另一个人在做不配套的事',
      '不用网络梗，梗会过期，情景不会'
    ]
  },
  '冷峻压抑': {
    school: '类型片',
    tools: [
      '信息差：列一张"观众知道 vs 角色知道"的表，每场戏拉大或缩小这个差',
      '安全空间逐层破裂：最熟悉的地方开始不对劲',
      '声音优先于画面：写"听见"比"看见"更压迫'
    ]
  },
  '温暖治愈': {
    school: '东方/东亚叙事',
    tools: [
      '用食物和重复的日常承载感情：同一碗面出现三次，每次不一样',
      '群像各有动作标签，不撞型（参考《七武士》）',
      '冲突不靠吵架，靠两个人都为对方着想但做法相反'
    ]
  }
};

/**
 * 不同类型对应的正文篇幅。
 * 刻意压短：小模型一次要满足格式、内容、结构三套约束，
 * 要求的字数越多，越容易顾此失彼（实测 300–450 字时格式遵守率明显下降）。
 * 宁可写短写准，不要写长写崩。
 */
const WORDS = {
  '3分钟短片': '200–280',
  '5分钟短片': '230–310',
  '10分钟短片': '250–330',
  '15分钟短片': '260–340',
  '竖屏短剧': '150–220',
  '独幕剧': '500–700',
  '片段练习': '250–350'
};

/** 每场的建议字数，认不出来的按 5 分钟短片算 */
function wordsFor(type) {
  return WORDS[normalizeType(type)] || WORDS['5分钟短片'];
}

/** 这个形式一共多长、几场，用来给模型一个总体的量感 */
function scaleLine(type) {
  const p = typePreset(type);
  return `${p.minutes} 分钟左右，共 ${p.count} ${p.unit}`;
}

export function parseOutline(text) {
  const lines = String(text || '').split(/\r?\n/);
  const out = [];
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    if (/^[【\[]/.test(line) && !/[｜|]/.test(line)) continue;

    const body = line
      .replace(/^\s*(?:第\s*)?[0-9一二三四五六七八九十]{1,3}\s*[集场幕条]\s*/, '')
      .replace(/^\s*[0-9]{1,3}\s*[.、)．]\s*/, '')
      .replace(/^\s*[-*·•—]\s*/, '')
      .trim();
    if (!body) continue;

    const parts = body.split(/[｜|]/).map(s => s.trim()).filter(Boolean);
    if (!parts.length) continue;

    out.push({
      no: out.length + 1,
      title: parts[0].replace(/[。，,]$/, ''),
      hook: parts[1] || '',
      cliff: parts[2] || '',
      raw: line
    });
  }
  return out;
}

export function buildOutlinePrompt(draft, packId = 'auto') {
  const unit = unitOf(draft.type);
  const count = Number(draft.count) || 8;
  const purpose = purposeOf(draft.purpose);

  return [
    ...sourceBlock(draft),
    '',
    '【创作信息】',
    `剧名：${draft.title || '（未命名）'}`,
    `形式：${draft.type}，共 ${count} ${unit}`,
    `用途：${purpose ? purpose.label + (purpose.spec ? '｜' + purpose.spec : '') : '未指定'}`,
    genreLine(draft.genres),
    `一句话故事：${draft.logline || '（未填）'}`,
    `人物小传：${draft.characters || '（未填）'}`,
    `核心冲突：${draft.conflict || '（未填）'}`,
    `结尾倾向：${draft.ending || '（未填，自己收）'}`,
    `风格：${draft.style || '写实克制'}`,
    '',
    `【任务】写 ${count} ${unit}的分场大纲。`,
    '【格式】严格每行一条，用"｜"分成四段，不要编号以外的符号、不要空行、不要总述：',
    `第1${unit}｜场次标题（6字以内）｜这一${unit}发生的事（要有具体动作，能拍出来）｜这一${unit}结束时局势怎么变了`,
    '',
    '【要求】',
    `- 地点总数控制在 ${Math.max(2, Math.ceil(count / 2))} 个以内，优先选学生借得到的景（宿舍、教室、出租屋、便利店、公交）`,
    `- 第1${unit}就进入矛盾，不要交代背景、不要人物自我介绍`,
    '- 每一场都写清"这一场谁想要什么"，目标要具体到动作层面',
    '- 最后一栏不要写"留下悬念"这种空话，要写清局势到底怎么变了：拿到了但多出新麻烦，或者没拿到还更糟',
    '- 全片至少要有一个"拿到了但有代价"的结果，不能每场都输',
    '- 结尾不要靠独白或抒情收，要靠一个动作或一条新信息收',
    `- ${MASTER_DEFAULT_RULE}`,
    '',
    '【节拍位置】按下面的节奏排，别把高潮堆在最后一场',
    beatsLine(draft),
    '',
    ...materialBlock(draft.materials),
    '',
    '【只输出大纲】不要解释、不要前言后语',
    '',
    ...packLines(packId),
    '',
    CRAFT
  ].join('\n');
}

/** 没选用途时的通用骨架 */
const DEFAULT_BEATS = [
  '激励事件——打破日常的那件事',
  '主角跨过门槛，回不去了',
  '中点——虚假胜利或虚假失败，赌注拉高',
  '最低点——主角什么都做不了',
  '高潮——用前面积累的东西解决，代价兑现',
  // 必须有这一项。少了它，场数一多（13 场）最后一场会落在高潮上，
  // 全片就没有收束，看完是悬着的。
  '结局——用一个动作或一条新信息收，不升华'
];

/**
 * 按用途给出每场的节拍任务。
 * 用途预设里带的是业界节拍表（10 分钟参赛版 / 60 秒广告版）压过的版本，
 * 用户改了场数就按比例取样，保证首尾仍是钩子和收束。
 */
function beatsLine(draft) {
  const count = Math.max(1, Number(draft.count) || 8);
  const purpose = purposeOf(draft.purpose);
  const src = (purpose && purpose.beats && purpose.beats.length) ? purpose.beats : DEFAULT_BEATS;
  if (count === 1) return `第1${unitOf(draft.type)}：${src[0]}`;
  // 首尾必须落在钩子和收束上，中间线性取值。
  // 用 floor 不用 round：round 会让"中点"整场被跳过（5 场时第 3 场直接变最低点）。
  const out = [];
  for (let i = 0; i < count; i++) {
    const idx = Math.floor(i * (src.length - 1) / (count - 1));
    out.push(`第${i + 1}${unitOf(draft.type)}：${src[idx]}`);
  }
  return out.join('\n');
}

/** 把风格翻译成「流派 + 核心工具」，让模型知道该用什么技法而不是只拿到一个形容词 */
function schoolLine(style) {
  const s = SCHOOL_BY_STYLE[style];
  if (!s) return style || '写实克制';
  return `${style}（${s.school}）——${s.tools.join('；')}`;
}

/**
 * 「按问题重写」用的提示词。
 * 和自由重来的区别：把质检命中的具体条目喂回去，让模型知道改哪儿，
 * 而不是又抽一次卡。对于能力有限的免费模型，这比"再写一遍"有效得多。
 */
export function buildRewritePrompt(brief, draft, ep) {
  const unit = unitOf(draft.type);
  const words = WORDS[draft.type] || '300–450';

  return [
    '【任务】下面是已经写好的一场戏，但有几处不合格。只修正这些问题，情节走向、人物关系、发生了什么事，一点都不许改。',
    '',
    brief,
    '',
    '【输出要求】',
    '- 保持一模一样的格式：场次行、人物行、正文',
    `- 仍然是第${ep && ep.no ? ep.no : 1}${unit}，篇幅 ${words} 字`,
    '- 台词写成「角色名：（动作）台词」，不要用引号',
    '- 结尾停在动作上',
    '- 只输出改好的正文，不要解释你改了什么',
    '',
    CRAFT
  ].join('\n');
}

export function buildEpisodePrompt(draft, ep, outlineAll, packId = 'auto') {
  const unit = unitOf(draft.type);
  const words = WORDS[draft.type] || '300–450';
  const purpose = purposeOf(draft.purpose);

  return [
    ...sourceBlock(draft),
    '',
    '【先记住这六条，违反任何一条都要重写】',
    '1. 台词必须单独成行，行首是人物名。不要写成「她说：…」「他的声音有些沉闷：…」',
    '2. 台词不用引号。写成「角色名：台词」或「角色名：（动作）台词」',
    '3. 【人物】那一行只写名字，用顿号分隔。不要抄年龄、身份、性格',
    '4. 叙述不要用括号包起来。（车厢内，灯光下，他坐着）这种写法是错的',
    '5. 不写箴言式台词。禁止："我是谁不重要，重要的是…"／"第几次不重要，重要的是…"／"你不必问我"／"我只是个过客"',
    '6. 结尾必须停在动作上，不写"画面定格""在夜色中显得格外显眼"',
    '这些词一个都不要出现：仿佛、缓缓、不禁、眸子、眼中闪过、嘴角勾起、心中涌起、空气凝固、时间静止、天啊、我的天、莫名的、显得有些、五味杂陈、他意识到、他明白',
    '',
    '【这一场要写什么】',
    `剧名：${draft.title || '（未命名）'}｜形式：${draft.type}（${scaleLine(draft.type)}）`,
    genreLine(draft.genres),
    `用途：${purpose ? purpose.label + (purpose.spec ? '｜' + purpose.spec : '') : '未指定'}`,
    `一句话故事：${draft.logline || '（未填）'}`,
    `场景任务：第${ep.no}${unit}「${ep.title || ''}」——${ep.hook || ''}`,
    `这一场结束时：${ep.cliff || '局势要发生一个变化'}`,
    `人物：${draft.characters || '（见设定）'}`,
    `核心冲突：${draft.conflict || '（未填）'}`,
    `风格：${schoolLine(draft.style)}`,
    '',
    '【全片分场大纲（只用来了解前后位置，不要复述）】',
    (outlineAll || '').trim(),
    '',
    ...sceneFuncLines(draft, ep),
    ...(sceneFuncLines(draft, ep).length ? [''] : []),
    ...materialBlock(draft.materials),
    '',
    '【格式长这样——注意：下面这个例子的场景、人物、情节都只是示范，一个字都不许搬进正文】',
    '场1 内景 便利店 夜',
    '【人物】店员、女生',
    '',
    '女生把泡面放在台面上，掏出手机，扫了两次没扫上。',
    '店员：（把扫码枪往她那边挪了挪）反了。',
    '女生把手机转过来。屏幕还亮着，是只猫的照片。',
    '女生：我妈的猫。今天走了。',
    '店员扫了一下，滴一声。',
    '店员：四块五。',
    '女生翻了翻口袋，又翻书包。店员把泡面往回挪了一点。',
    '女生：（把手机扣在台面上）我明天来给。',
    '店员把泡面推回去，又从身后货架上拿了根火腿肠，搁在泡面上。',
    '店员：猫不能吃这个。',
    '女生：（愣了一下）……嗯。',
    '店员：火腿肠送你的。泡面记账。',
    '女生拿走了火腿肠，泡面留在台面上。',
    '',
    '【这场戏该怎么走】',
    '- 只写这一场，不要分成多场',
    '- 先想清楚：主角这一场想要什么？跟他真正需要的是不是同一回事？',
    '- 他进场时是什么状态，离场时变成什么状态？必须不一样',
    `- 至少 4 个自然段，叙述和台词交错，总篇幅 ${words} 字`,
    `- ${MASTER_DEFAULT_RULE}`,
    '',
    '【这些写法是错的，照着改】',
    '✗ 心中突然涌上一股莫名的熟悉感 → ✓ 这地方他来过。台阶第三级是坏的。',
    '✗ 仿佛这样能抓住什么 → ✓ 他把袋子捏扁，又松开。',
    '✗ 微笑着回答，目光停留片刻 → ✓ 她没抬头，把菜单推过去。',
    '✗ 揉了摻惺忪的睡眼 → ✓ 揉眼睛。',
    '✗ 动作有些笨拙 → ✓ 动作慢了一拍。',
    '',
    '【最后检查】引号有没有？人物有没有在说箴言？结尾是不是动作？',
    '',
    ...packLines(packId),
    '',
    CRAFT
  ].join('\n');
}

const DIRECTION_HINT = {
  '更口语': '把书面语、长句、成语式表达改成日常口语，允许短句和语气词，但不加网络烂梗。',
  '更紧凑': '删掉重复信息和多余铺垫，压到原长度的 80% 左右，所有情节点必须保留。',
  '加强冲突': '把对抗显性化：加一句直接顶回去的台词、加一个可见的动作；不新增人物和场景。',
  '去AI味': '删掉"仿佛/不禁/缓缓/空气中弥漫着/心中五味杂陈"这类词，删掉解释性心理描写，改成可拍的动作和具体台词。',
  '修语病': '只改错别字、标点、搭配不当、指代不清，不动风格和情节。',
  '补钩子': '在结尾补一个新信息或反转，制造悬念；前面内容不动。',
  // 选中它就等于换了一套任务：不是清理文字，是把剧本改写成 AI 视频工具读得懂的拍摄脚本。
  // 这条会走 buildAiDramaPrompt，不参与下面的通用润色提示词。
  'AI短剧化': '把剧本改写成 AI 视频工具能直接读懂的拍摄脚本：补空间关系、光线材质、人物定妆、可拍动作分解、场间衔接。'
};

/**
 * AI 短剧化的专用提示词。
 *
 * 和通用润色的区别是方向相反：润色做减法（删AI味、压长度），
 * 这个做加法——必须补充空间、光线、定妆、动作细节，字数一定会变长，
 * 所以不能再套"字数相差不超过 15%"那类限制。
 *
 * 依据是 2026-10 对国产三强（可灵/即梦/Vidu）实测经验的归纳：
 * 1. 提示词拆成「主体—动作—镜头—氛围」，堆形容词模型反而乱
 * 2. 单条只生成 5–10 秒，一个镜头只能做一件事
 * 3. 角色一致性靠"同一套定妆描述反复复用"，不复用必换脸
 * 4. 画面里的文字全是乱码，字幕必须后期加
 */
export function buildAiDramaPrompt({ text, strength = '中', extraDirs = [] }) {
  const actLevel = strength === '轻'
    ? '动作行尽量保留原句，只补【空间】【定妆】【收尾画面】【下一场从哪接】四种行。'
    : strength === '重'
      ? '动作行全部重写：每个动作一行，写到 5 秒能拍完的粒度，写清起点和终点。'
      : '动作行拆到一行一个动作，长动作拆开；原有的动作意思保留，补上起点和终点。';

  const extra = extraDirs.length
    ? '\n【另外还要照顾到这几个方向】\n' + extraDirs.map(d => '- ' + (DIRECTION_HINT[d] || d)).join('\n')
    : '';

  return [
    '【任务】把下面这段剧本改写成「AI 视频工具能直接读懂的拍摄脚本」。',
    '读者是 AI 视频生成工具（即梦 / 可灵）。它没有生活常识：你不写出来，它就拍错。',
    '你写"他很着急"，模型只能自己猜一个着急的样子——于是每个镜头长得都不一样，剪在一起就散了。',
    '',
    '【要解决的四个问题，逐条对照着改】',
    '',
    '1. 空间感——观众看完第一句就知道这是什么地方、人在哪',
    '   每场开头加【空间】行：环境是什么、人在这个环境的哪个位置、关键道具摆在哪儿、',
    '   彼此距离多远、谁挡着谁、人看向哪一边。',
    '   ✗ 宿舍里，两个人在说话。',
    '   ✓ 六人宿舍，四张上床下桌。小周坐在下铺床边，钥匙放在堆着饭盒的书桌边缘；',
    '     小林站在上铺梯子第三级，半张脸被床板挡住，低头看手机。两人相距两步。',
    '',
    '2. 真实感——所有描写落到材质、颜色、新旧、光线方向上',
    '   ✗ 房间很乱，气氛压抑。',
    '   ✓ 桌上三天没洗的饭盒压着充电线，泡面汤在桌沿干成一层油印；',
    '     窗帘拉着一半，午后阳光从左边切进来，把桌面的灰照得清清楚楚。',
    '   ✗ 她生气了。',
    '   ✓ 她把手机反扣在桌上，屏幕朝下，拇指在桌沿来回蹭了两下。',
    '',
    '3. 动作可拍——一行一个动作，写清谁、做什么、怎么做、做多久',
    '   - 一个动作不超过 5 秒。AI 视频工具一条只生成 5–10 秒，',
    '     写"他坐下来沉默了十分钟"，模型只能给一个模糊的长镜头。',
    '   - 每个动作有起点和终点：手从哪出发、落到哪、眼睛看哪边。',
    '   - 禁止心理描写（"他心想""他感到""他意识到"）——AI 看不见内心，',
    '     全部改成动作、物件，或者一句说出口的话。',
    `   - ${actLevel}`,
    '',
    '4. 连接感——上一场怎么走到下一场',
    '   每场结尾加两行：',
    '   【收尾画面】这场停在哪个画面或哪个动作上。',
    '   【下一场从哪接】下一场第一笔从哪个画面、动作或声音长出来。',
    '   转场只能从这三类里选，而且要具体：',
    '   · 动作接着切——本场最后一个动作没做完，下一场第一帧接着做完',
    '   · 遮挡入画——有人或有东西从镜头前掠过，划过之后已经是下一个场景',
    '   · 声音先入——本场还没结束，下一场的声音先进来（上课铃、手机震、雨声）',
    extra,
    '',
    '【格式】',
    '- 保留原场次行、人物行、台词。台词一个字都不能改。',
    '- 【空间】紧跟场次行。',
    '- 【定妆】写本场出场人物的外形服装。跨场必须逐字一致——',
    '  AI 换一场就换脸，九成是因为这一行每场写得不一样。',
    '- 动作行不加前缀，一行一个动作。',
    '- 【收尾画面】【下一场从哪接】只在本场结尾出现一次。',
    '',
    '【绝对不能做】',
    '- 不改情节、不改人物关系、不加剧情、不减剧情、不改任何一个字台词',
    '- 不写"镜头语言""蒙太奇""构图精美"这类词——AI 看不懂评价，只看得见描述',
    '- 不让画面里出现任何文字（AI 生成的文字全是乱码）。需要字幕的地方单独写【字幕】',
    '- 不写"背景虚化""浅景深"这类摄影参数——AI 视频工具不认，写了反而干扰',
    '',
    '【只输出改写后的文本，不要任何解释】',
    '',
    '------ 原文开始 ------',
    text,
    '------ 原文结束 ------'
  ].filter(x => x !== '').join('\n');
}

export function buildPolishPrompt({ text, directions = [], strength = '中', type = '短片' }) {
  const dirs = directions.length ? directions : ['去AI味'];

  // 选中 AI 短剧化就走另一套任务：做加法而不是做减法，
  // 字数一定变长，所以通用润色的幅度限制（不超过 8%/15%/20%）不能套。
  if (dirs.includes('AI短剧化')) {
    return buildAiDramaPrompt({
      text,
      strength,
      extraDirs: dirs.filter(d => d !== 'AI短剧化')
    });
  }

  const rules = dirs.map(d => '- ' + (DIRECTION_HINT[d] || d)).join('\n');
  const level = strength === '轻'
    ? '只做轻度调整，尽量保留原句，与原文字数相差不超过 8%。'
    : strength === '重'
      ? '可以大幅改写句子结构和用词，但情节、人物、场次顺序一点都不能变，字数相差不超过 20%。'
      : '中等幅度调整，字数相差不超过 15%。';

  return [
    '【任务】润色下面这段剧本。',
    `【润色方向】\n${rules}`,
    `【改动幅度】${level}`,
    '',
    '【绝对不能做的事】',
    '- 不新增剧情、不新增人物、不改变情节走向和场次结构',
    '- 不删除关键信息（谁做了什么、说了什么）',
    '- 不加解释、不加括号备注、不加"润色后"之类的前缀',
    '- 不要写成小说，保持剧本格式（场次行、人物行、角色名：台词）',
    '',
    '【只输出润色后的文本】',
    '',
    '------ 原文开始 ------',
    text,
    '------ 原文结束 ------'
  ].join('\n');
}

export function buildContinuePrompt({ script, prevText, goal, targetWords, materials = [], nextNo, packId = 'auto' }) {
  const unit = unitOf(script.type);
  // 剧作法卡取【喂给 AI 的提示】段（同生成页），其他类维持摘要截断
  const matText = materials.length
    ? '\n【可引用的素材（可选用，不必全用）】\n' + materials.map(m => {
        const body = m.cat === '剧作法' ? craftPromptOf(m.body) : String(m.body || '').slice(0, 160);
        return `· ${m.name}：${body}`;
      }).join('\n')
    : '';
  // 续写也要带着全片结构走：大纲在生成链路有、续写链路之前丢了
  const outline = Array.isArray(script.outline) ? script.outline : [];
  const eps = script.episodes || [];
  const writtenCount = eps.filter(e => (e.content || '').trim()).length;
  const totalCount = outline.length || eps.length;

  return [
    '【项目设定（锁定，不得改动）】',
    `剧名：${script.title || '（未命名）'}`,
    `形式：${script.type}`,
    `一句话故事：${script.logline || '（未填）'}`,
    `人物小传：${script.characters || '（未填）'}`,
    `核心冲突：${script.conflict || '（未填）'}`,
    script.ending ? `结尾倾向：${script.ending}` : '',
    matText,
    ...(outline.length ? [
      '',
      '【分场大纲（正文必须沿这个结构推进，不得偏离）】',
      ...outline.map((o, i) => `第${o.no || i + 1}场：${o.title || ''}｜${o.hook || ''}`)
    ] : []),
    '',
    `【已写进度】正文已写 ${writtenCount} 场（共约 ${totalCount} 场）`,
    '',
    '【前情（紧接着这些内容往下写）】',
    String(prevText || '').slice(-1800),
    '以上前情为最后 1800 字，更早的情节请依据分场大纲回忆',
    '',
    `【这一段要发生的事】${goal || '顺着前文的矛盾继续推进，把局势再拧紧一格'}`,
    `【篇幅】约 ${targetWords || 700} 字`,
    '',
    '【硬性要求】',
    `- 场次编号从 场${nextNo || ''} 接着往下排，格式与前文完全一致`,
    '- 沿用前文的人物称呼、语气、已经埋下的设定，不许凭空加新人物',
    '- 第一段直接承接上一段最后一句话的情绪，不要重新交代背景',
    '- 结尾要留下一个变化，不要收尾抒情',
    '- 只输出续写的正文，不要解释、不要重复前文',
    '',
    ...packLines(packId),
    '',
    CRAFT
  ].join('\n').replace(/\n{3,}/g, '\n\n');
}

/* ---------------- 三份交作业文书：梗概 / 人物小传 / 创作阐述 ---------------- */

const DOC_SPECS = {
  synopsis: {
    title: '故事梗概',
    ask: `写这个故事梗概，300-500 字，一到两段：
- 按开端—发展—转折—结局的顺序概括完整故事，包括结局（交作业的梗概要让老师看完知道全片讲什么）
- 只写拍得出来的事件，不写主题分析，不用"这部电影讲述"这类句式
- 人物用名字，关键转折交代清楚
- 语言干净，不堆形容词`
  },
  bios: {
    title: '人物小传',
    ask: `给剧本里的每个主要人物各写一段小传，每人 200-400 字：
- 每人一段，第一行是「人物名：一句身份定位」
- 正文顺序：外在（年龄/身份/外形特征）→ 想要什么（外在动机）→ 为什么（前史）→ 真正需要什么（内在需求）→ 结尾他变成了什么（弧光）
- 细节具体到能指导演员：习惯动作、说话方式、一个标志物；不许写"他是一个内向的人"这种空话
- 主要人物 2-4 个，按戏份排序`
  },
  statement: {
    title: '创作阐述',
    ask: `写创作阐述（导演阐述），800 字左右，分四节，每节用「一、二、三、四」开头：
一、主题立意：这个故事到底想说什么，为什么此刻值得拍
二、叙事构思：结构选择与节奏设计，关键转折怎么埋、放在哪一场
三、视听语言：影像基调、色彩与光线方案、镜头与声音的总体思路——结合剧本里的具体场面说，不空谈
四、风格参考与执行：2-3 部参考片名并说明借它什么；学生团队执行的可行性（场景数、演员数、拍摄周期）
语言是创作者第一人称，不要出现"本片""该作品"这类官方腔`
  }
};

export const DOC_KINDS = ['synopsis', 'bios', 'statement'];
export function docTitleOf(kind) {
  return (DOC_SPECS[kind] || {}).title || kind;
}

/** 交作业文书提示词：梗概 / 人物小传 / 创作阐述（基于剧本定稿生成） */
export function buildDocsPrompt({ script, kind, purposeLabel = '', packId = 'auto' }) {
  const spec = DOC_SPECS[kind];
  if (!spec) return '';
  const eps = script.episodes || [];
  const fullText = eps.map(e => e.content || '').join('\n\n');
  const head = fullText.slice(0, 3600);
  const tail = fullText.length > 4200 ? '\n……（中间略）……\n' + fullText.slice(-1200) : '';

  return [
    '【项目设定（锁定，不得改动）】',
    `剧名：${script.title || '（未命名）'}`,
    `形式：${script.type || '短片'}`,
    `用途：${purposeLabel || '课程作业'}`,
    `一句话故事：${script.logline || '（未填）'}`,
    `人物（按「名字｜他想要的｜他真正需要的｜他相信的谎言」填写）：${script.characters || '（未填）'}`,
    `核心冲突：${script.conflict || '（未填）'}`,
    script.style ? `风格倾向：${script.style}` : '',
    '',
    '【剧本正文（以此为准，不得虚构剧本里没有的情节）】',
    head + tail,
    '',
    `【任务】${spec.ask}`,
    '【硬性要求】',
    '- 只输出文书正文，不要解释、不要自评、不要用 markdown 标记',
    '- 事实以剧本正文为准，不许编造剧本里没有的人物和情节',
    '',
    ...packLines(packId)
  ].join('\n').replace(/\n{3,}/g, '\n\n');
}

/* ---------------- 老师批语改稿：批语 → 结构化对照表 → 逐条应用 ---------------- */

/** 批语改稿提示词：输入老师批语与剧本正文，输出机器可解析的修改对照表 */
export function buildRevisePrompt({ script, feedback, packId = 'auto' }) {
  const eps = (script.episodes || []).map((e, i) => `【${e.title || '第' + (i + 1) + '场'}】\n${e.content || ''}`).join('\n\n');
  return [
    '【任务】',
    '老师给了一份批语。请把批语逐条落成「修改对照表」：每条指出问题、原文、改后的句子。',
    '',
    '【老师批语（可能不止一条，也可能口语化，你要拆成一条条可执行的修改）】',
    String(feedback || '').slice(0, 1600),
    '',
    '【剧本正文（原文必须逐字抄自这里，方便程序自动替换）】',
    eps.slice(0, 4200),
    '',
    '【输出格式（严格遵守，程序要逐条解析）】',
    '每条修改用下面的格式，条目之间用一行 --- 分隔：',
    '【条目 N】',
    '问题：一句话说清老师指的是什么',
    '原文：<剧本里需要改的那句话，逐字抄，不要改写、不要省略>',
    '改为：<修改后的句子>',
    '',
    '【硬性要求】',
    '- 老师没提到的地方不要动；批语里的形容词（比如"节奏太平"）要落到具体的句子',
    '- 「原文」必须能在剧本正文里一字不差地找到；找不到就选最接近的那句并在「问题」里注明"原句略有出入"',
    '- 如果某条批语是方向性的（不是改某句），也给出一条：原文写该处所在场次的第一行场次行，"改为"给具体的改法说明（以「改法：」开头）',
    '- 不要输出对照表以外的任何内容',
    '',
    ...packLines(packId)
  ].join('\n').replace(/\n{3,}/g, '\n\n');
}

/** 解析对照表：[{ no, problem, original, revised }] */
export function parseReviseTable(text) {
  const items = [];
  const blocks = String(text || '').split(/^\s*---+\s*$/m);
  for (const block of blocks) {
    const no = (block.match(/【条目\s*(\d+)】/) || [])[1];
    const problem = (block.match(/问题：\s*([^\n]+)/) || [])[1];
    const original = (block.match(/原文：\s*([^\n]+)/) || [])[1];
    const revised = (block.match(/(?:改为|改法)：\s*([\s\S]+?)(?=\n【条目|\n---|$)/) || [])[1];
    if (!problem || !revised) continue;
    items.push({
      no: Number(no) || items.length + 1,
      problem: problem.trim(),
      original: (original || '').trim(),
      revised: revised.trim()
    });
  }
  return items;
}

/** 把一条修改应用到剧本正文：返回 { applied, field, epTitle, manual } */
export function applyReviseItem(script, item) {
  const findOrig = item.original && !item.original.startsWith('改法：');
  for (const ep of script.episodes || []) {
    const c = ep.content || '';
    if (findOrig && c.includes(item.original)) {
      ep.content = c.replace(item.original, item.revised);
      ep.updatedAt = Date.now();
      return { applied: true, epTitle: ep.title, manual: false };
    }
    // 宽松匹配：去标点后前缀一致也算命中
    if (findOrig && item.original.length > 8) {
      const strip = s => s.replace(/[，。！？“”「」：、\s]/g, '');
      const idx = strip(c).indexOf(strip(item.original).slice(0, 12));
      if (idx >= 0) {
        // 按标点重建位置过于复杂，交给手动处理并给出定位
        return { applied: false, epTitle: ep.title, manual: true, hint: item.original };
      }
    }
  }
  // 方向性批语（"改为"以「改法：」开头）：不自动改，列为手动项
  return { applied: false, epTitle: '', manual: true, hint: item.revised.startsWith('改法：') ? item.revised : '' };
}
