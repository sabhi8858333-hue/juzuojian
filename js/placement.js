/**
 * 能力测评：分班测（定位）+ 晋级测（复测）+ 三体系切换。
 *
 * 设计依据（全部可核验，见 competition/能力测评与晋级方案.md）：
 * - 分班测试是「定位」，形成性评估是「导航」——两种评估用途不同（TESOL 测评方法）
 * - 分项能力剖面：总体等级之外各维度独立评级，「总体 B1 但词汇强口语弱」看得见
 *   （北京爱迪学校 Band System，2026）
 * - 「定期复测比凭感觉判断进步可靠」（CEFR 测评方法对比文）
 * - 维度取自教育部《职业教育专业教学标准》：
 *   戏剧影视表演 550205（台词/表演/镜头前表演/剧目/形体/声乐）、
 *   戏曲表演 550203（四功唱念做打、五法手眼身法步；腿毯把子身段唱念剧目锣鼓经）、
 *   影视编导 560204（剧作/导演/剪辑/视听语言）
 *
 * 判级纪律：
 * - 固定卷不假装自适应（自适应要数百题才稳，Examinizer 题库是数百题量级；
 *   每维只有 4 题就老实做固定卷，材料里如实写「粗估」）
 * - 自评量表不进判级（CEFR 文献：自评容易高估），只用于学生自我认知
 * - 实操不进测评（机器判不了），实操关在阶段出口的作品要求里——两道关卡各管各的
 */

/* ───────────────────────── 体系（三轨） ───────────────────────── */

export const TRACKS = [
  {
    id: 'director',
    name: '编导',
    major: '影视编导（560204）',
    desc: '剧作、导演、剪辑——把故事拍出来',
    dims: ['script', 'structure', 'visual', 'editing', 'source', 'ai']
  },
  {
    id: 'acting',
    name: '表演',
    major: '戏剧影视表演（550205）',
    desc: '台词、表演、镜头前——把人演出来',
    dims: ['lines', 'method', 'camera_acting', 'repertoire', 'ai']
  },
  {
    id: 'opera',
    name: '戏曲',
    major: '戏曲表演（550203）',
    desc: '四功五法、程式、剧种——把戏立起来',
    dims: ['gongfa', 'genres', 'chengshi', 'opera_rep', 'ai']
  }
];

export function trackById(id) {
  return TRACKS.find(t => t.id === id) || null;
}

/* ───────────────────────── 维度定义 ───────────────────────── */

export const DIMS = {
  // 编导轨（560204 核心能力）
  script:   { name: '剧本解读', track: 'director', ability: '剧本解读' },
  structure:{ name: '剧作结构', track: 'director', ability: '剧作结构' },
  visual:   { name: '视听语言', track: 'director', ability: '分镜设计' },
  editing:  { name: '剪辑节奏', track: 'director', ability: '剪辑节奏' },
  source:   { name: '素材研读', track: 'director', ability: '素材研读' },
  // 表演轨（550205 核心课）
  lines:    { name: '台词', track: 'acting', ability: '台词' },
  method:   { name: '表演方法', track: 'acting', ability: '演员指导' },
  camera_acting: { name: '镜头前表演', track: 'acting', ability: '镜头语言' },
  repertoire: { name: '剧目赏析', track: 'acting', ability: '剧本解读' },
  // 戏曲轨（550203 四功五法）
  gongfa:   { name: '四功五法', track: 'opera', ability: '程式动作' },
  genres:   { name: '剧种知识', track: 'opera', ability: '程式动作' },
  chengshi: { name: '程式动作', track: 'opera', ability: '程式动作' },
  opera_rep:{ name: '剧目赏析', track: 'opera', ability: '剧本解读' },
  // 三轨共有
  ai:       { name: 'AI 边界与合规', track: 'all', ability: '素材研读' }
};

/* ───────────────────────── 等级 ───────────────────────── */

export const GRADES = [
  { id: 'S', name: 'S 卓越', min: 7, desc: '全对——已有自己的方法论' },
  { id: 'A', name: 'A 优',   min: 6, desc: '难题也对——有判断力' },
  { id: 'B', name: 'B 良',   min: 5, desc: '基础全对——细节要打磨' },
  { id: 'C', name: 'C 中',   min: 3, desc: '单项能做——有硬伤' },
  { id: 'D', name: 'D 起步', min: 0, desc: '刚接触——从基础课开始' }
];

export function gradeOf(score) {
  return GRADES.find(g => score >= g.min) || GRADES[GRADES.length - 1];
}

/** 下一档目标（契约用）：D→C / C→B / B→A / A→S；已 S 则保持。 */
export function nextTarget(score) {
  if (score >= 7) return { id: 'S', score: 7, keep: true };
  if (score >= 6) return { id: 'S', score: 7, keep: false };
  if (score >= 5) return { id: 'A', score: 6, keep: false };
  if (score >= 3) return { id: 'B', score: 5, keep: false };
  return { id: 'C', score: 3, keep: false };
}

/**
 * can-do 描述语（每维每级一句「我能……」）——把裸分翻成可感知的能力描述。
 * 依据 CEFR：等级差异体现在范围、复杂度、自主性，不发裸分、不做跨轨比较。
 * 文案全部为本产品自设（非官方能力认定），只描述「知识与判断」的当前位置。
 */
export const CAN_DO = {
  script: {
    S: '我能看出潜台词与结构功能，并说清为什么要这样改',
    A: '我能拆出人物目标与阻力，判断一场戏是留还是删',
    B: '我能认出冲突和潜台词，但改写理由还说不充分',
    C: '我能说出这场戏在争什么，但抓不住没说出口的那层',
    D: '我还在弄明白「什么叫一场戏有冲突」'
  },
  structure: {
    S: '我能按三幕与节拍重排一场戏，并预判观众在哪松手',
    A: '我能指出一场戏缺的是目标、阻力还是转折',
    B: '我能看出起承转合，但说不清中段为什么拖',
    C: '我知道有开头和结尾，但分不清中间该发生什么',
    D: '我还在学「开头—对抗—结尾」各自的任务'
  },
  visual: {
    S: '我能用景别、机位、轴线解释一场戏的视点与态度',
    A: '我能按情绪选景别与机位，并说出理由',
    B: '我认得景别与轴线，偶尔会跳轴',
    C: '我知道特写和远景不一样，但说不清为什么选它',
    D: '我还在学「镜头里每个选择都在替谁说话」'
  },
  editing: {
    S: '我能用剪辑点与声音设计重写一场戏的节奏',
    A: '我能听懂场面的节拍，并在该切的地方切',
    B: '我知道节奏有快有慢，但不敢在该停的地方停',
    C: '我常跟着音乐点剪，忽略情绪的起落',
    D: '我还在学「剪掉什么」比「拍什么」更难'
  },
  source: {
    S: '我能把一条素材的出处、口径与适用边界说清楚',
    A: '我能查权威来源，并把「待核」和「已核」分开',
    B: '我会找出处，但偶尔把传闻当事实',
    C: '我知道要查资料，但不知道先查谁',
    D: '我还在学「没有出处的素材不能当事实」'
  },
  ai: {
    S: '我能说明 AI 在创作各环节的边界，并如实留痕',
    A: '我知道哪些环节 AI 不能代写、哪些可以辅助',
    B: '我知道要标注 AI，但声明写得含糊',
    C: '我大概知道 AI 要标识，但说不清为什么',
    D: '我还在了解「AI 用了要声明」这条底线'
  },
  lines: {
    S: '我能用气息、声音与停顿把潜台词送出去',
    A: '我能用停顿和音量变化演出台词背后的意思',
    B: '我能读准字音与重音，但情绪层次偏单一',
    C: '我能背熟台词，但像在念而不是在说',
    D: '我还在练「气—声—字」的基本功'
  },
  method: {
    S: '我能从规定情境出发建立完整的人物行动线',
    A: '我能用行动三要素拆解并演出一场戏',
    B: '我知道要「真听真看真感受」，但容易演结果',
    C: '我懂得概念，上台还是不知道手往哪放',
    D: '我还在学「规定情境」是什么'
  },
  camera_acting: {
    S: '我能按景别与镜头运动调整表演的分寸',
    A: '我知道镜头前要做减法，能给出可用的反应',
    B: '我懂得收着演，但近景里表情还是偏满',
    C: '我常把舞台的演法直接搬到镜头前',
    D: '我还在区分「舞台」和「镜头前」的差别'
  },
  repertoire: {
    S: '我能从一部作品里抽出一条可迁移的创作规律',
    A: '我能拆出关键场面的调度、结构与选择',
    B: '我能说出好看在哪，但说不出所以然',
    C: '我看完只记得剧情，记不住手法',
    D: '我还在学「看戏要看出它是怎么搭起来的」'
  },
  gongfa: {
    S: '我能把四功五法拆成可练的每日功课并示范',
    A: '我能说出四功五法的内容并做到基本规范',
    B: '我认得唱念做打，但身上还不够顺',
    C: '我知道有「四功五法」，但叫不全',
    D: '我还在认「唱念做打、手眼身法步」'
  },
  genres: {
    S: '我能讲清一个剧种的身世、行当与代表剧目',
    A: '我能说出福建五大剧种各自的特色与源流',
    B: '我知道几个剧种名，但分不清地域与声腔',
    C: '我只知道「福建有很多戏」，说不具体',
    D: '我还在认识「福建有哪些剧种」'
  },
  chengshi: {
    S: '我能把程式动作拆成物理动作写进分镜或提示词',
    A: '我能说出常见程式的意思与用法',
    B: '我认得云手、圆场，但做不标准',
    C: '我看过程式，但不知道它表示什么',
    D: '我还在学「程式不是随便的动作」'
  },
  opera_rep: {
    S: '我能把折子戏的结构与程式讲给同学听',
    A: '我能从一折戏里看出冲突怎么浓缩',
    B: '我能欣赏唱腔，但说不清结构',
    C: '我看戏曲主要看热闹',
    D: '我还在学「怎么看一折戏」'
  }
};

/** 取某维某级的 can-do 句子；无则返回空串。 */
export function canDoOf(dim, gradeId) {
  const g = CAN_DO[dim];
  return g && g[gradeId] ? g[gradeId] : '';
}

/* ───────────────────────── 题库 ───────────────────────── */
/* 每维 4 题，难度 1/1/2/3，权重同难度。每题必带 explain——测评即教学。 */

export const QUESTIONS = [
  // ── AI 边界与合规（三轨共有，晋级硬门槛）──
  { dim: 'ai', diff: 1, q: '写剧本正文这一环，AI 能替你写吗？',
    options: ['能，AI 写得快', '不能——正文是必须自己写的环节', '看心情', '写长篇时可以'],
    answer: 1,
    explain: '正文是作业要考的核心能力，AI 代写等于没学。剧作间的 AI 边界把正文列为红灯：不能代写。' },
  { dim: 'ai', diff: 1, q: 'AI 参与生成的视频导出时要做什么？',
    options: ['什么都不用', '删掉 AI 参与的部分', '按国家规定加上 AI 生成标识', '换个名字发布'],
    answer: 2,
    explain: '《人工智能生成合成内容标识办法》（2025-09-01 施行）要求 AI 生成内容必须标识。剧作间导出的每一帧都自带标识。' },
  { dim: 'ai', diff: 2, q: 'AI 生成的大纲你觉得不错，直接用了。交作业时该怎么做？',
    options: ['不用提，大纲不是正文', '在 AI 使用声明里如实写明这一环节', '说是自己写的', '把 AI 名字删掉'],
    answer: 1,
    explain: '如实声明是底线。剧作间的 AI 使用台账自动记录每次调用，声明页一键生成——用了什么环节、贡献比例多少，写得清清楚楚。' },
  { dim: 'ai', diff: 3, q: '下面哪种说法对？',
    options: ['绿灯环节（找资料）的 AI 结果可以直接引用不用核对',
              '红灯环节只要声明了就能用',
              '任何环节的 AI 输出采信前都要自己核对',
              'AI 说的都对，核对浪费时间'],
    answer: 2,
    explain: 'AI 会编造——「待核」素材不能当事实写就是同一个道理。核对是每个环节的事，区别只是介入深度。' },

  // ── 编导：剧本解读 ──
  { dim: 'script', diff: 1, q: '一场戏里的「冲突」指的是？',
    options: ['吵架', '人物的目标遇到了阻力', '画面色彩不搭', '台词太长'],
    answer: 1,
    explain: '没有阻力的目标不成戏。判断一场戏立不立得住，先问「谁想要什么，什么拦着他」。' },
  { dim: 'script', diff: 1, q: '「潜台词」是？',
    options: ['字幕里的小字', '没说出口的真实意思', '台词的背景音乐', '剧本的备注'],
    answer: 1,
    explain: '台词说的是一层，心里想的是另一层——两层之间的落差就是戏。契诃夫的对白功夫全在这。' },
  { dim: 'script', diff: 2, q: '拉片分析一场戏，最先看什么？',
    options: ['演员长得好不好看', '镜头和场面调度怎么服务叙事', '配乐好不好听', '字幕有没有错字'],
    answer: 1,
    explain: '拉片不是看电影，是拆机器：为什么这个时刻切特写、为什么机位往左移——每个选择都在讲故事。' },
  { dim: 'script', diff: 3, q: '这段台词有什么问题：「我很难过，因为失去了你，我心里空空的。」',
    options: ['太短了', '把情绪直接说了出来，没有潜台词', '用词太文雅', '没有主语'],
    answer: 1,
    explain: '情绪被台词说尽，观众就没活干了。好的写法是让人物说别的——说天气、说晚饭——让观众自己品出难过。' },

  // ── 编导：剧作结构 ──
  { dim: 'structure', diff: 1, q: '三幕结构里，第二幕的主要任务是？',
    options: ['介绍人物', '对抗不断升级，主角被逼到墙角', '结尾升华', '放彩蛋'],
    answer: 1,
    explain: '第二幕是「对抗升级」：主角越努力阻力越大，直到中点反转、低谷——第三幕才有得爆发。' },
  { dim: 'structure', diff: 1, q: '「钩子」（hook）应该放在哪？',
    options: ['片尾字幕', '越晚越好', '开场尽快让观众想知道接下来会发生什么', '中间随便'],
    answer: 2,
    explain: '短视频时代观众的耐心以秒计——钩子不是开场白，是「凭什么看下去」的承诺。' },
  { dim: 'structure', diff: 2, q: '「人物弧光」说的是？',
    options: ['人物打光的角度', '人物内在需求与认知的转变轨迹', '演员的身高曲线', '角色的戏份多少'],
    answer: 1,
    explain: '开头不信、结尾信了；开头逃避、结尾面对——这条内在转变线才是观众记住角色的原因。' },
  { dim: 'structure', diff: 3, q: '一场戏：信息观众全都知道了，也没有推进任何人的目标。该删吗？',
    options: ['留着，拍都拍了', '该删——不推进目标、无新信息的戏是死戏', '加长它', '放在片头当背景'],
    answer: 1,
    explain: '判一场戏的去留只有两条硬标准：推进目标，或给新信息。两条都不占，再好看也是死戏。' },

  // ── 编导：视听语言 ──
  { dim: 'visual', diff: 1, q: '特写镜头最擅长表达什么？',
    options: ['地理环境', '细节与情绪的强度', '时间流逝', '人群关系'],
    answer: 1,
    explain: '特写是「注意力的指挥棒」：观众看什么、多在乎，由景别说了算。' },
  { dim: 'visual', diff: 1, q: '对话场景的「轴线」是指？',
    options: ['摄影机移动路径', '对话双方的空间关系线，跨过去人物方向会跳', '灯光的走线', '剧本的行文脉络'],
    answer: 1,
    explain: '180 度原则：机位都在关系线同一侧，A 永远看左、B 永远看右。跳轴观众的方位感就断了。' },
  { dim: 'visual', diff: 2, q: '不小心跳轴了，最常用的补救是？',
    options: ['观众不会发现', '插入中性镜头或让主体运动重新确立方向', '把整场戏删掉', '加字幕说明'],
    answer: 1,
    explain: '中性镜头（正面视角）不携带左右信息，过完这个镜头方向重置——这是剪辑台上救跳轴的标准动作。' },
  { dim: 'visual', diff: 3, q: '同样一个人物坐着的画面，什么时候该用俯拍？',
    options: ['任何时候都行', '想表达人物处境弱势、被环境压制的时候', '为了省布景', '俯拍显脸小'],
    answer: 1,
    explain: '机位高度是态度：俯视贬、仰视扬、平视敬。选机位先问「这场戏里这个人处在什么位置」。' },

  // ── 编导：剪辑节奏 ──
  { dim: 'editing', diff: 1, q: '对话正反打的剪辑节奏通常是？',
    options: ['越快越好', '跟着情绪节拍走——平稳对话稳切，爆发时刻才提速', '每三秒必须切', '一个镜头拍到底'],
    answer: 1,
    explain: '节奏服务情绪：稳是蓄力，切是爆发。全程快切等于全程喊叫，观众会麻木。' },
  { dim: 'editing', diff: 1, q: '「J-cut」是指？',
    options: ['_JUMP 转场', '下一个镜头的声音先于画面进来', '剪辑软件的快捷键', '一种字体'],
    answer: 1,
    explain: '声音先入画面后到，观众被声音带进下一场——转场最顺滑的方式之一。' },
  { dim: 'editing', diff: 2, q: '一场戏的「节拍」（beat）是指？',
    options: ['背景音乐的鼓点', '情绪或行动的转折点', '每分钟的镜头数', '片长单位'],
    answer: 1,
    explain: '数节拍是剪辑师读剧本的基本功：这场戏有几个转折，每个转折是剪辑点。' },
  { dim: 'editing', diff: 3, q: '两个中景正反打说的是同一个信息，怎么处理？',
    options: ['都留着对称美', '删一个，或换成反应镜头——用听的人的脸上戏推进情绪', '加慢动作', '叠化过渡'],
    answer: 1,
    explain: '重复信息是剪辑的天敌。反应镜头既删了冗余，又把情绪往前推了一步——一举两得。' },

  // ── 编导：素材研读 ──
  { dim: 'source', diff: 1, q: '引用一条素材（如历史事实）进剧本，必须带上？',
    options: ['出处', '自己的感想', '英文翻译', '表情包'],
    answer: 0,
    explain: '没有出处的素材就是编造。剧作间闽派素材的复制与入库都强制带出处，就是这个纪律。' },
  { dim: 'source', diff: 1, q: '标了「待核」的素材能不能当事实写进剧本？',
    options: ['能，反正差不多', '不能——核实之前只能当线索，不能当事实', '看字数多少', '老师没说就不能'],
    answer: 1,
    explain: '「待核」的意思是「还没找到权威出处」。写进去观众信了，就是以讹传讹。' },
  { dim: 'source', diff: 2, q: '要写一个非遗戏曲题材，第一步做什么？',
    options: ['先写个感人的故事', '找权威出处核对剧种的术语、流程与行当，别凭想象写', '先定演员', '先想片名'],
    answer: 1,
    explain: '非遗题材最容易被「想象」毁掉——把程式拍成舞蹈、把行当写错。先考据，再动笔。' },
  { dim: 'source', diff: 3, q: '关于闽剧，下面哪句是对的？',
    options: ['闽剧用闽南话演唱', '闽剧流行于福州，用福州方言，2006 年列入国家级非遗', '闽剧就是歌仔戏', '闽剧只有武戏'],
    answer: 1,
    explain: '闽剧（福州戏）用福州方言，2006 年列入第一批国家级非遗名录。别和用闽南语的歌仔戏混了。' },

  // ── 表演轨：台词 ──
  { dim: 'lines', diff: 1, q: '台词里「停顿」的作用是？',
    options: ['演员忘词了', '让潜台词浮出来——没说的那部分在停顿里', '凑时长', '给观众休息'],
    answer: 1,
    explain: '停顿是台词的标点里的标点：该停不停，情绪没有出口；不该停乱停，节奏全散。' },
  { dim: 'lines', diff: 1, q: '「气、声、字」三者的关系是？',
    options: ['各练各的', '气是底座——气息不稳，声音和咬字都塌', '字最重要其他随便', '都靠天赋'],
    answer: 1,
    explain: '台词课第一学期练的就是这个：用气息驾驭声音，声音托住字，字带上情。' },
  { dim: 'lines', diff: 2, q: '同样一句「你走吧」，什么情况下最难演？',
    options: ['喊出来的时候', '轻声说、但心里全是挽留的时候', '背对观众的时候', '说得越快越难'],
    answer: 1,
    explain: '台词的难度不在音量在矛盾：说的和想的越相反，越考验控制力。' },
  { dim: 'lines', diff: 3, q: '判断：这句台词的处理好在哪——「回来啦？（不看他，继续擦桌子）」',
    options: ['不好，应该看着对方说', '好在动作与台词的反差——嘴上平淡，动作里有情绪', '好在音量大', '好在押韵'],
    answer: 1,
    explain: '「不看他+继续擦桌子」是潜台词的动作化：等了很久、委屈、还有气——全在擦桌子的手上。' },

  // ── 表演轨：表演方法 ──
  { dim: 'method', diff: 1, q: '「规定情境」指的是？',
    options: ['导演规定的走位', '剧本给定的时代、环境、人物关系等一切前提', '排练时间表', '舞台尺寸'],
    answer: 1,
    explain: '斯坦尼体系的第一课：演员的一切行动都必须从规定情境出发——同一句话，情境不同演法全不同。' },
  { dim: 'method', diff: 1, q: '舞台行动的三要素是？',
    options: ['做什么、为什么做、怎么做', '唱、跳、演', '走位、台词、表情', '开机、拍摄、收工'],
    answer: 0,
    explain: '行动三要素是表演的地基：没有「为什么做」的动作是走过场，观众看得出来。' },
  { dim: 'method', diff: 2, q: '「交流与适应」练的是什么？',
    options: ['和对手戏演员真实地互相影响，而不是各演各的', '跟观众聊天', '记台词的速度', '走位的角度'],
    answer: 0,
    explain: '舞台上的假交流一眼假：对手说哭了你在等自己的词。真交流是「被对方改变」。' },
  { dim: 'method', diff: 3, q: '排一段「等待迟到的人」，最重要的是建立什么？',
    options: ['背熟台词', '等待中的时间感——每个小动作都是时间在流', '化妆到位', '站位固定'],
    answer: 1,
    explain: '等待戏演的是时间：看表、踱步、坐下又起来——观众从动作密度里读出等了多久。' },

  // ── 表演轨：镜头前表演 ──
  { dim: 'camera_acting', diff: 1, q: '镜头前表演和舞台表演最大的区别是？',
    options: ['没有区别', '镜头放大一切——舞台要送给最后一排，镜头要收给特写', '镜头前要更夸张', '镜头前不用记台词'],
    answer: 1,
    explain: '舞台靠形体和声音送到远处；镜头前一个眼神就是全部——「微相学」说的就是这个。' },
  { dim: 'camera_acting', diff: 1, q: '近景里最忌讳的是？',
    options: ['表情太满——眉毛胡子一起动，镜头前一个微表情就够了', '眨眼', '说话', '呼吸'],
    answer: 0,
    explain: '特写里皱眉+撇嘴+叹气一起上，观众不知道看哪。镜头前表演做减法。' },
  { dim: 'camera_acting', diff: 2, q: '导演说「给个反应」，演员该做什么？',
    options: ['看镜头笑', '继续在人物里真实地「被影响」——反应是听出来的，不是演出来的', '摆个表情包脸', '看提词器'],
    answer: 1,
    explain: '反应镜头的价值在于真实——你在听的时候真的被触动了，特写才立得住。' },
  { dim: 'camera_acting', diff: 3, q: '长镜头里的表演和分切镜头最大的不同是？',
    options: ['长镜头更轻松', '长镜头要求完整的过程感——情绪必须从头长到尾，不能跳', '长镜头不用走位', '没有不同'],
    answer: 1,
    explain: '分切可以借剪辑救情绪，长镜头无处藏——一个长镜头就是一次完整的舞台行动。' },

  // ── 表演轨：剧目赏析 ──
  { dim: 'repertoire', diff: 1, q: '读剧本做人物小传，核心是弄清什么？',
    options: ['人物的服装', '人物想要什么、为什么得不到、为此付出什么代价', '演员颜值', '出场次数'],
    answer: 1,
    explain: '欲望—障碍—代价，是人物小传的三根柱子。缺一根，角色就是纸片。' },
  { dim: 'repertoire', diff: 1, q: '《雷雨》的戏剧结构属于？',
    options: ['开放式', '锁闭式——冲突高度集中在一个时空爆发', '散文式', '音乐剧结构'],
    answer: 1,
    explain: '锁闭式结构（回溯式）：三十年恩怨压缩在一天爆发，张力极强——曹禺的结构功夫在课本里就该看懂。' },
  { dim: 'repertoire', diff: 2, q: '看经典剧目拉片，最该记录的是？',
    options: ['明星八卦', '关键场面的「为什么」——为什么此刻停顿、为什么这个调度', '票房数据', '服化道品牌'],
    answer: 1,
    explain: '赏析的产出是「可迁移的判断」，不是观后感。每记一条「为什么」，就是在攒自己的方法论。' },
  { dim: 'repertoire', diff: 3, q: '判断：独幕剧和高密度短片的结构训练价值在哪？',
    options: ['省预算', '时空压缩逼着你在小体量里完成完整的起承转合——练的是结构效率', '不用请大演员', '好通过'],
    answer: 1,
    explain: '小体量是结构训练器：三分钟讲完一个完整故事，比三十分钟难十倍——因为每秒都得有用。' },

  // ── 戏曲轨：四功五法 ──
  { dim: 'gongfa', diff: 1, q: '戏曲「四功」是指？',
    options: ['唱、念、做、打', '生、旦、净、丑', '手、眼、身、步', '吹、拉、弹、唱'],
    answer: 0,
    explain: '四功：唱念做打；五法：手眼身法步。这两句是戏曲表演的总纲，记不牢别谈入门。' },
  { dim: 'gongfa', diff: 1, q: '戏曲「五法」是指？',
    options: ['唱念做打翻', '手、眼、身、法、步', '生旦净末丑', '皮黄昆梆'],
    answer: 1,
    explain: '五法是身体的五个运用部门：手势、眼神、身段、法度（整体规矩）、台步。' },
  { dim: 'gongfa', diff: 2, q: '「趟马」这个程式表示什么？',
    options: ['骑马行路', '下马休息', '买马', '马受伤'],
    answer: 0,
    explain: '舞台上无马——扬鞭、勒马、圆场，一套程式让观众「看见」了马。程式的本质是约定的真实。' },
  { dim: 'gongfa', diff: 3, q: '判断：为什么戏曲演员「台上一分钟，台下十年功」？',
    options: ['戏服难穿', '程式是高度提炼的身体语言——每个动作都是千锤百炼的技术与美学的合体', '台词太长', '乐队要等'],
    answer: 1,
    explain: '程式不是随意动作，是几代艺人提炼的「可复用的表现单位」——练的是精确，不是大概。' },

  // ── 戏曲轨：剧种知识 ──
  { dim: 'genres', diff: 1, q: '福建五大剧种「梨园戏、莆仙戏、闽剧、高甲戏、歌仔戏」的共同点是？',
    options: ['都用普通话', '都是国家级非物质文化遗产', '都是最近新创的', '都只唱不演'],
    answer: 1,
    explain: '五大剧种全部列入国家级非遗名录——这是写福建戏曲题材最基本的盘面认知。' },
  { dim: 'genres', diff: 1, q: '唯一「跨越海峡」的剧种是？',
    options: ['闽剧', '莆仙戏', '歌仔戏（芗剧）', '高甲戏'],
    answer: 2,
    explain: '歌仔戏发源于福建漳州、成形于台湾，是两岸共同孕育的剧种——官方表述是「海峡两岸人民共同创造」。' },
  { dim: 'genres', diff: 2, q: '梨园戏被称作？',
    options: ['南戏活化石', '百戏之祖', '东方歌剧', '闽南话剧'],
    answer: 0,
    explain: '梨园戏保存了大量宋元南戏的剧目与音乐——「活化石」三个字说的是学术分量。' },
  { dim: 'genres', diff: 3, q: '写一个「台湾歌仔戏班回福建寻根」的故事，历史依据最硬的一条是？',
    options: ['编一个就行', '歌仔戏源自漳州锦歌，在台湾成形后回传福建闽南——双向流动有史料可查', '两岸没有戏曲交流', '只听过没依据'],
    answer: 1,
    explain: '「漳州锦歌→台湾歌仔戏→回传闽南成为芗剧」这条双向流动线，是两岸戏曲同源的实证，也是最硬的故事骨架。' },

  // ── 戏曲轨：程式动作 ──
  { dim: 'chengshi', diff: 1, q: '「云手」属于五法里的？',
    options: ['手法', '眼法', '步法', '唱功'],
    answer: 0,
    explain: '云手是手法的基础程式——双手圆弧运行，练的是腰与手的协调。' },
  { dim: 'chengshi', diff: 1, q: '梨园戏「十八步科母」是？',
    options: ['十八种乐器', '梨园戏表演的基础程式步法体系', '十八出戏', '十八个行当'],
    answer: 1,
    explain: '「科母」是梨园戏基本程式的术语——剧作间的程式字典第一条就是它。' },
  { dim: 'chengshi', diff: 2, q: '通用 AI 画一个「梨园戏悲伤女子」，最大的问题是什么？',
    options: ['画得太慢', '它不懂程式——画出来是通用哭脸，没有「毒错」「运环」的物理形态', '分辨率低', '不会配色'],
    answer: 1,
    explain: '程式口诀不在大模型的训练数据里——这就是剧作间把程式写成可追溯提示词的原因：文化知识是壁垒。' },
  { dim: 'chengshi', diff: 3, q: '给 AI 写戏曲分镜提示词，正确的做法是？',
    options: ['写「一个古装女子」，AI 会懂', '把程式动作的物理拆解写进去——甩袖的方向、脚步的节奏、眼神的落点', '只写情绪词', '让 AI 自由发挥'],
    answer: 1,
    explain: '物理化拆解是程式进 AI 的唯一通道：模型不懂口诀，但懂「左袖向前甩出、右手按于腰间」。' },

  // ── 戏曲轨：剧目赏析 ──
  { dim: 'opera_rep', diff: 1, q: '看戏曲剧目学结构，和看影视最大的不同是？',
    options: ['没有不同', '戏曲是「时空自由」的结构——一场锣鼓可以是十年，学习它怎么交代时间', '戏曲没有结构', '只看唱腔'],
    answer: 1,
    explain: '戏曲的时空跳跃比影视更自由——「圆场」一步十里。这种结构能力反哺影视创作。' },
  { dim: 'opera_rep', diff: 1, q: '折子戏的价值是？',
    options: ['短所以不重要', '一折就是一次完整的冲突浓缩——最适合学习「小体量讲完整故事」', '只给儿童看', '过时了'],
    answer: 1,
    explain: '折子戏是戏曲的「片段教学单元」——和高密度短片的训练价值同构。' },
  { dim: 'opera_rep', diff: 2, q: '传统戏的「上场引子、坐场诗」起什么作用？',
    options: ['凑时间', '开场快速立人物——自报家门让观众三分钟知道他是谁、要什么', '换场休息', '给字幕'],
    answer: 1,
    explain: '这是最高效的人物说明书——短视频的「开场三秒立人设」其实戏曲几百年前就解决了。' },
  { dim: 'opera_rep', diff: 3, q: '判断：把传统折子戏改编成短视频，最该保留什么？',
    options: ['全部原样搬', '程式的表现力与冲突结构——形式可以变，骨法不能丢', '只留唱段', '服装'],
    answer: 1,
    explain: '改编不是搬运：留骨法（程式与冲突结构），换皮（时长与媒介）——这是守正创新的本义。' }
];

export function questionsOf(trackId) {
  const t = trackById(trackId);
  if (!t) return [];
  return QUESTIONS.filter(q => t.dims.includes(q.dim));
}

export function questionsOfDim(dim) {
  return QUESTIONS.filter(q => q.dim === dim);
}

/* ───────────────────────── 判级 ───────────────────────── */

/**
 * 按维度判分：score = Σ答对题的难度权重（权重=难度，满分 7）。
 * 返回 { score, max, grade, wrong } —— wrong 含每题对错与解析（测评即教学）。
 */
export function gradeDim(dim, answers = {}) {
  const qs = questionsOfDim(dim);
  let score = 0;
  let max = 0;
  const detail = [];
  for (const q of qs) {
    max += q.diff;
    const picked = answers[q.q];
    const ok = picked === q.answer;
    if (ok) score += q.diff;
    detail.push({ q: q.q, picked, answer: q.answer, ok, diff: q.diff, explain: q.explain });
  }
  const g = gradeOf(max ? score / max * 7 : 0);
  // gradeOf 按满分 7 的绝对分数线判；此处 score 已是 7 分制权重和
  const grade = qs.length ? gradeOf(score) : null;
  return { dim, score, max, grade, detail, gradeName: grade ? grade.name : '无题', gradeDesc: grade ? grade.desc : '' };
}

/** 整卷测评：按体系判全部维度 */
export function gradeAll(trackId, answers = {}) {
  const t = trackById(trackId);
  if (!t) return null;
  const dims = t.dims.map(d => gradeDim(d, answers));
  const weakest = dims.slice().sort((a, b) => (a.score - b.score))[0];
  return { trackId, dims, weakest, at: Date.now() };
}

/* ───────────────────────── 薄弱项推荐 ───────────────────────── */
/* 全部指向已有资产：课程资源库（28 条）与闽派素材库（36 条）与功能入口。 */

export const REMEDY = {
  script:   { res: ['r-s1-01', 'r-s1-03'], lib: '全部', go: '#/edu', goLabel: '去课程资源学拉片',
    why: '拉片课直接对这一维——看一场戏怎么被拆开' },
  structure:{ res: ['r-s1-01'], lib: '全部', go: '#/edu', goLabel: '去课程资源学剧作结构',
    why: '剧作结构课在 S1 资源里；学完回创作页把大纲搭一遍' },
  visual:   { res: ['r-s2-02', 'r-s2-03'], lib: '全部', go: '#/shots/list', goLabel: '去分镜工坊练机位',
    why: '视听语言与分镜课直接对这一维；分镜工坊里连轴线检查都内置了' },
  editing:  { res: ['r-s3-01', 'r-s4-01'], lib: '全部', go: '#/shots/film', goLabel: '去成片工坊练剪辑',
    why: '导演艺术课的剪辑模块与成片工坊对应' },
  source:   { res: ['r-fj-01', 'r-fj-05'], lib: '闽台精神', go: '#/assets/library', goLabel: '去闽派素材练考证',
    why: '去素材库按「闽派素材」练考证习惯——每条都带出处' },
  lines:    { res: ['r-s2-01'], lib: '非遗传统', go: '#/edu', goLabel: '去课程资源学台词',
    why: '台词课与精读批注互相印证' },
  method:   { res: ['r-s3-02', 'r-s3-03'], lib: '非遗传统', go: '#/edu', goLabel: '去课程资源学演员指导',
    why: '导演基础课里「演员指导」模块直接对这一维' },
  camera_acting: { res: ['r-s2-02'], lib: '全部', go: '#/shots/film', goLabel: '去成片工坊看景别',
    why: '视听语言课的景别章节直接对「镜头前表演」的分寸' },
  repertoire: { res: ['r-s1-03', 'r-s3-04'], lib: '全部', go: '#/edu', goLabel: '去课程资源学赏析',
    why: '经典影片鉴赏与拉片课——赏析的产出是可迁移的判断' },
  gongfa:   { res: ['r-s2-05', 'r-s2-07'], lib: '非遗传统', go: '#/assets/library', goLabel: '去看传承人示范',
    why: '传承人授课视频是程式最直观的示范；程式字典 25 条配套' },
  genres:   { res: ['r-fj-05'], lib: '非遗传统', go: '#/assets/library', goLabel: '去闽派素材看剧种',
    why: '剧种知识在闽派素材「非遗传统」板块里有盘面认知' },
  chengshi: { res: ['r-s2-05', 'r-s2-06', 'r-s2-07'], lib: '非遗传统', go: '#/assets/library', goLabel: '去看传承人示范',
    why: '梨园戏/莆仙戏/高甲戏传承人课程——程式只有看真人示范才学得会' },
  opera_rep:{ res: ['r-s3-03', 'r-s2-08'], lib: '非遗传统', go: '#/edu', goLabel: '去课程资源学戏曲鉴赏',
    why: '闽台戏曲鉴赏是唯一把两岸剧种放一起讲的课程' },
  ai:       { res: [], lib: '', go: '#/declare', goLabel: '去 AI 使用声明页',
    why: '去「AI 使用声明」页把机制看一遍——边界三档、台账、声明怎么生成' }
};

/* 结果页「去对应页面」的可读标签——避免落进「创作」入口的不同 tab 让用户以为全跳创作 */
export function remedyLabel(dim) {
  const r = REMEDY[dim];
  return r ? (r.goLabel || r.go) : '';
}

/**
 * 精准课程推荐：薄弱维度的 ability → 课程资源（真实存在的 id/title/org/url）。
 * 先看 REMEDY.res 指定的课程，不够再用 ability 匹配补齐，最多 4 条。
 * 数据来自 course-resources.js（28 条全部带出处与核验日期，不编造）。
 */
export function recommendCoursesFor(dim, resources, limit = 4) {
  const rem = REMEDY[dim];
  if (!rem || !Array.isArray(resources)) return [];
  const ability = (DIMS[dim] || {}).ability || '';
  const byId = rem.res.map(id => resources.find(r => r.id === id)).filter(Boolean);
  // AI 边界没有专门课程，不按 ability 兜底塞「素材研读」的课——那是硬凑，不是推荐
  const byAbility = dim === 'ai' ? [] : resources.filter(r => r.ability === ability && !byId.some(x => x.id === r.id));
  return [...byId, ...byAbility].slice(0, limit);
}

/**
 * 个性化成长方案：按全维度判级分三档（起步/进阶/冲刺），每档绑定真实资源与站内动作。
 * 依据「测—学—练—测」闭环（中国教育新闻网 2025-10）与三层资源推送（基础/提升/拓展）。
 * 返回纯数据，视图层负责渲染——这样方案可复制、可打印、可进教师端留痕。
 */
export function growthPlan(graded, resources = []) {
  if (!graded || !Array.isArray(graded.dims)) return null;
  const t = trackById(graded.trackId);
  const sorted = graded.dims.slice().sort((a, b) => a.score - b.score);
  const weakest = sorted[0];
  const strongest = sorted[sorted.length - 1];
  const avg = Math.round(graded.dims.reduce((s, d) => s + d.score, 0) / graded.dims.length * 10) / 10;
  const overall = gradeOf(Math.round(avg));

  const courses = recommendCoursesFor(weakest.dim, resources);
  const masters = courses.filter(r => /传承人|名师|教授|院长/.test(r.org || ''));
  const rem = REMEDY[weakest.dim] || {};

  // 三档：以最薄弱维为主攻，次薄弱维为辅，最强维做保持
  const nextWeak = sorted[1] && sorted[1].score < 7 ? sorted[1] : null;
  const phases = [
    {
      level: '基础层 · 补短板',
      target: `${DIMS[weakest.dim].name} 从 ${weakest.gradeName.split(' ')[0]} 提到 C 以上`,
      actions: [
        `学：看完《${courses[0] ? courses[0].title : DIMS[weakest.dim].name + '相关课程'}》${courses[0] ? '（' + courses[0].org + '）' : ''}`,
        `练：${rem.why || '按推荐课程做一遍配套练习'}`,
        '记：在课程资源里点「学后快测」，答对才算学过'
      ],
      resources: courses.slice(0, 2).map(r => r.id),
      check: '一周后回测评页复测这一维，看有没有涨'
    },
    {
      level: '提升层 · 练应用',
      target: `把${DIMS[weakest.dim].name}用进一次真实创作`,
      actions: [
        `做：完成一个用到「${DIMS[weakest.dim].name}」的阶段任务（教学中心领取）`,
        ...(nextWeak ? [`带：顺手补「${DIMS[nextWeak.dim].name}」（${nextWeak.gradeName.split(' ')[0]}）`] : ['带：把已学会的方法讲给同学听一遍']),
        '留：过程证据链自动记录，教师端可见'
      ],
      resources: courses.slice(0, 3).map(r => r.id),
      check: '交作业后看教师批改与 AI 使用台账'
    },
    {
      level: '拓展层 · 冲更高',
      target: `冲 ${overall.id === 'D' || overall.id === 'C' ? 'B' : 'A'} 档，保持优势维`,
      actions: [
        `强项保持：${DIMS[strongest.dim].name} 已是 ${strongest.gradeName.split(' ')[0]}，做一次示范给同学看`,
        `进阶：${rem.goLabel || '去对应页面'}，用真实作品而非仅凭答题证明能力`,
        '复测：完整再测一次，对比上次看提升'
      ],
      resources: courses.slice(0, 2).map(r => r.id),
      check: '复测报告里看「与上次对比」的提升维数'
    }
  ];

  return {
    track: t ? t.name : '',
    dims: graded.dims.map(d => ({ dim: d.dim, name: DIMS[d.dim].name, score: d.score, grade: d.gradeName })),
    overall: overall.name,
    avg,
    weakest: { dim: weakest.dim, name: DIMS[weakest.dim].name, grade: weakest.gradeName },
    strongest: { dim: strongest.dim, name: DIMS[strongest.dim].name, grade: strongest.gradeName },
    courses,
    masters,
    phases,
    // 纯文本版，供「复制方案 / 交作业附页 / 教师留痕」
    asText() {
      const lines = [
        `【剧作间 · 个性化成长方案】${this.track}｜综合 ${this.overall}（均分 ${this.avg}）`,
        `最薄弱：${this.weakest.name}（${this.weakest.grade}）｜最强：${this.strongest.name}（${this.strongest.grade}）`,
        '',
        ...this.phases.map((p, i) => [
          `${i + 1}. ${p.level}｜目标：${p.target}`,
          ...p.actions.map(a => '   - ' + a),
          '   检验：' + p.check
        ].join('\n')),
        '',
        '推荐课程（真实公开资源，出处与核验日期见课程资源库）：',
        ...courses.map(r => `   · ${r.title} — ${r.org} ${r.url}`),
        '',
        '说明：测评为知识与判断的粗估，动手能力强弱另看阶段作品；本方案随复测更新。'
      ];
      return lines.join('\n');
    }
  };
}

/* ───────────────────────── 晋级 ───────────────────────── */
/* 每阶段的门槛维度（映射到测评维度 id）。AI 边界永远是门槛之一。 */

export const PROMOTE_GATE = {
  S1: { dims: ['script', 'source', 'ai'], label: '剧本解读 + 素材研读' },
  S2: { dims: ['visual', 'structure', 'ai'], label: '视听语言 + 剧作结构' },
  S3: { dims: ['editing', 'method', 'ai'], label: '剪辑节奏 + 表演方法（场面调度）' },
  S4: { dims: ['structure', 'editing', 'ai'], label: '全链综合' }
};

/**
 * 晋级判定：门槛维度全部 ≥ B（score≥5）且 AI 边界 ≥ B。
 * 返回 { pass, checks } —— checks 逐条可展示。
 */
export function canPromote(stageId, graded) {
  const gate = PROMOTE_GATE[stageId];
  if (!gate || !graded) return { pass: false, checks: [] };
  const byDim = new Map(graded.dims.map(d => [d.dim, d]));
  const checks = gate.dims.map(id => {
    const d = byDim.get(id);
    return {
      dim: id,
      name: d ? DIMS[id].name : id,
      ok: !!d && d.score >= 5,
      score: d ? d.score : 0,
      gradeName: d ? d.gradeName : '未测'
    };
  });
  return { pass: checks.every(c => c.ok), checks };
}

/* ───────────────────────── 历史存取 ───────────────────────── */

const HIST_KEY = 'placement:history';
const TRACK_KEY = 'placement:track';

function lsGet(key, fallback) {
  try {
    const v = JSON.parse(localStorage.getItem(key));
    return v === null || v === undefined ? fallback : v;
  } catch {
    return fallback;
  }
}

function lsSet(key, val) {
  try {
    localStorage.setItem(key, JSON.stringify(val));
  } catch { /* 隐私模式存不了就当没有 */ }
}

const PROMOTED_KEY = 'placement:promoted';

/** 已通过晋级的最高阶段（'S1'..'S4' 或 ''）。只升不降——事实一旦达成不会回退。 */
export function promotedStage() {
  return lsGet(PROMOTED_KEY, '');
}

export function recordPromote(stageId) {
  if (!PROMOTE_GATE[stageId]) return promotedStage();
  const order = ['', 'S1', 'S2', 'S3', 'S4'];
  const cur = promotedStage();
  if (order.indexOf(stageId) > order.indexOf(cur)) lsSet(PROMOTED_KEY, stageId);
  return promotedStage();
}

export function currentTrack() {
  return lsGet(TRACK_KEY, 'director');
}

export function setTrack(id) {
  if (trackById(id)) lsSet(TRACK_KEY, id);
}

export function loadHistory() {
  return lsGet(HIST_KEY, []);
}

export function saveHistory(entry) {
  const h = loadHistory();
  h.unshift({ at: Date.now(), ...entry });
  if (h.length > 20) h.length = 20;
  lsSet(HIST_KEY, h);
  return h;
}

/** 两次测评的对比（增值评价的核心输出） */
export function compare(prev, now) {
  if (!prev || !now) return null;
  const rows = now.dims.map(d => {
    const p = prev.dims.find(x => x.dim === d.dim);
    return { dim: d.dim, name: d.gradeName, prev: p ? p.score : null, now: d.score,
             delta: p ? d.score - p.score : null };
  });
  const up = rows.filter(r => r.delta > 0).length;
  return { rows, up, total: rows.length };
}

/* ───────────────────────── 教师复核（测评异议） ───────────────────────── */
/* TC260 教育指引 6.5：学生对测评结果有异议时，须提供人工复核渠道并留痕。 */

const REVIEW_KEY = 'placement:reviews';

export function loadReviews() {
  return lsGet(REVIEW_KEY, []);
}

/** 记录一次教师人工复核结论（不自动改学生分数——以教师结论与后续复测为准）。 */
export function saveReview({ verdict = '维持原判', note = '' } = {}) {
  const list = loadReviews();
  list.unshift({
    at: Date.now(),
    verdict: String(verdict || '维持原判').slice(0, 40),
    note: String(note || '').slice(0, 200)
  });
  if (list.length > 20) list.length = 20;
  lsSet(REVIEW_KEY, list);
  return list;
}
