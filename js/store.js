/**
 * 应用状态与数据读写。
 * 内存里保留一份，界面直接读；写操作同时落到 IndexedDB。
 */
import * as db from './db.js';
import { snapshot } from './process-trace.js';
import { uid, todayKey } from './ui.js';
import { toMaterial, presetById } from './library-presets.js';

/**
 * 素材的分类。
 * 前五类是"零件"（写的时候往场景里放），
 * 「思路」是"装配图"——整部戏怎么搭、每集怎么排，用在动笔之前。
 * 「手法」是"怎么拍"——运镜 / 转场 / 氛围 / 声音的导演手法卡，用在分镜和出片之前。
 * 「剧作法」是"怎么写"——三幕 / 钩子 / 弧光的故事结构知识卡，用在动笔和改稿之前。
 */
export const MATERIAL_CATS = ['人物', '场景', '道具', '金句', '桥段', '思路', '手法', '剧作法'];


/**
 * 形式按课程阶段分组。
 *
 * 之前是一个 7 项的平铺下拉框，学生选的时候看不出区别，
 * 也看不出"我现在该写哪一种"。按课程阶段分组之后，
 * 选择本身就是一次定位：我在读几年级、要交什么。
 */
export const TYPE_STAGES = [
  {
    stage: '课堂练习',
    note: '低年级，练一场戏的调度',
    items: ['3分钟短片', '片段练习']
  },
  {
    stage: '短片作业',
    note: '期中到期末，能完整讲一个转折',
    items: ['5分钟短片', '10分钟短片']
  },
  {
    stage: '毕业与投奖',
    note: '人物弧线要完整，副线要收',
    items: ['15分钟短片', '30分钟短片', '竖屏短剧']
  },
  {
    stage: '戏剧课',
    note: '一个空间演到底，靠台词和调度推进',
    items: ['独幕剧']
  }
];

export const SCRIPT_TYPES = TYPE_STAGES.flatMap(g => g.items);

/**
 * 每种形式的"物理参数"。
 * 学生做作业时最先被问到的就是"几分钟"，所以形式直接按片长分，
 * 而不是笼统的"短片"——后者会让模型不知道该写三场还是十三场。
 */
export const TYPE_PRESETS = {
  '3分钟短片': { unit: '场', count: 3, minutes: 3, stage: '课堂练习', hint: '课堂练习：一件事、一两个场景，够一个转折就行' },
  '片段练习': { unit: '场', count: 3, minutes: 4, stage: '课堂练习', hint: '表演/导演课：只练一场戏的调度，不追求完整故事' },
  '5分钟短片': { unit: '场', count: 5, minutes: 5, stage: '短片作业', hint: '期中作业：能完整讲一个转折加一个代价' },
  '10分钟短片': { unit: '场', count: 10, minutes: 10, stage: '短片作业', hint: '期末作业：够放两三个转折，副线可以进来了' },
  '15分钟短片': { unit: '场', count: 13, minutes: 15, stage: '毕业与投奖', hint: '毕业作品或投奖：人物弧线要完整，副线要收' },
  '30分钟短片': { unit: '场', count: 22, minutes: 30, stage: '毕业与投奖', hint: '毕业设计长片档：22 场左右，主线副线交织，人物弧光完整，交稿 3 万字上下' },
  '竖屏短剧': { unit: '场', count: 3, minutes: 3, stage: '毕业与投奖', hint: '1–3 分钟竖屏：前 3 秒必须抓住人，只讲一件事' },
  '独幕剧': { unit: '幕', count: 3, minutes: 20, stage: '戏剧课', hint: '戏剧课：一个空间演到底，靠台词和调度推进' }
};

export const UNIT_LABEL = {
  '3分钟短片': '场',
  '5分钟短片': '场',
  '10分钟短片': '场',
  '15分钟短片': '场',
  '竖屏短剧': '场',
  '独幕剧': '幕',
  '片段练习': '场',
  // 旧版数据里的类型，保留映射，避免老剧本的单位错乱
  短片: '场',
  长片: '场',
  短剧: '场',
  电影: '场',
  话剧: '幕',
  口播: '条'
};

/** 把旧类型归一到新形式，老数据打开不会变成空白 */
export function normalizeType(t) {
  if (TYPE_PRESETS[t]) return t;
  if (t === '独幕剧' || t === '话剧') return '独幕剧';
  if (t === '长片' || t === '电影') return '15分钟短片';
  if (t === '片段练习') return '片段练习';
  if (t === '短剧' || t === '口播') return '竖屏短剧';
  return '5分钟短片';
}

/** 取形式的物理参数，认不出来的按 5 分钟短片算 */
export function typePreset(t) {
  return TYPE_PRESETS[normalizeType(t)];
}

/**
 * 题材，按生活场景分组。
 *
 * 每个题材都配了「切口」——这个题材里真实会发生的事。
 * 只给标签不给切口，模型只会写"她很焦虑"；
 * 给了"考研：二战、家里催、图书馆占座"，它才写得出具体的东西。
 *
 * 分组是按编导学生的真实选材路径排的：从自己住的宿舍、家里、
 * 同龄人，到社会上看见的人，到比赛常投的主流题材，到类型片和形式实验。
 */
export const GENRE_GROUPS = [
  {
    name: '校园',
    note: '自己正在经历的生活',
    items: ['宿舍矛盾', '暗恋', '考研', '社团', '毕业', '师生', '校园霸凌', '考试作弊',
      '转专业', '奖学金', '勤工俭学', '军训']
  },
  {
    name: '家庭',
    note: '过年回家才会正面撞上的事',
    items: ['原生家庭', '留守', '二胎', '父母离异', '代际沟通', '返乡', '催婚',
      '家暴阴影', '赡养', '遗产纠纷', '重男轻女', '单亲妈妈']
  },
  {
    name: '青春',
    note: '同龄人正在过的关',
    items: ['异地恋', '初恋', '初入社会', '身份焦虑', '容貌焦虑', '社交恐惧',
      '友情破裂', '辍学', 'gap year', '追星', '电竞']
  },
  {
    name: '社会',
    note: '每天路过、但没认真看过的人',
    items: ['外卖骑手', '租房', 'AI 换脸', '网络暴力', '老龄化', '城乡差异',
      '医闹', '裁员', '直播带货', '电信诈骗', '摆摊', '网约车']
  },
  {
    name: '时代与主流',
    note: '比赛和主题创作最常投的方向',
    items: ['乡村振兴', '非遗传承', '大国工匠', '抗洪救灾', '戍边军人',
      '扶贫干部', '社区治理', '快递下乡', '老兵', '进城务工']
  },
  {
    name: '类型',
    note: '有明确类型契约，观众带着期待进场',
    items: ['悬疑', '科幻', '恐怖', '喜剧', '犯罪', '奇幻', '惊悚', '谍战', '武侠', '灾难']
  },
  {
    name: 'AI 短剧热门',
    note: '实拍拍不起，AI 里免费',
    items: ['玄幻修仙', '末日丧尸', '怪兽灾祸', '科幻机甲', '民国奇情', '重生复仇',
      '系统流', '豪门恩怨', '悬疑探案', '时间循环', '盗墓探险', '西部公路']
  },
  {
    name: '形式实验',
    note: '靠拍法和结构本身成立',
    items: ['伪纪录片', '一镜到底', '无对白', '多屏', '固定机位', '黑白', '单角色', '循环结构']
  }
];

/** 扁平列表，给搜索和兼容用 */
export const GENRES = GENRE_GROUPS.flatMap(g => g.items);

/** 题材切口：这个题材里真实会发生的事，写进提示词让模型有的抓 */
export const GENRE_HINTS = {
  宿舍矛盾: '作息对不上、卫生没人管、借钱不还、半夜带人回来、背后议论',
  暗恋: '不敢说、找借口接近、吃醋、替对方去追别人、毕业前没说出口',
  考研: '二战、家里催、图书馆占座、出分那一刻、复试被刷',
  社团: '招新凑人数、排节目、经费不够、退社、社长换届',
  毕业: '散伙饭、答辩、找房子、送人走、行李寄不回去',
  师生: '偏心的老师、打小报告、补考、毕业前的一次谈话、推荐信',
  校园霸凌: '沉默的旁观者、群里传的视频、转学、家长的「一个巴掌拍不响」',
  考试作弊: '小抄、替考、举报、被抓那一刻、处分公示',
  转专业: '笔试面试、原专业挽留、跟不上新课、学籍转出截止日',
  奖学金: '综测加分、公示、被举报、评议会的匿名投票',
  勤工俭学: '图书馆值班、发传单、被同学认出、月底的转账',
  军训: '站军姿、拉歌、晕倒、告别教官、晒脱皮的后颈',

  原生家庭: '过年回家、打电话要钱、偏心、翻旧账',
  留守: '爷爷奶奶、视频通话、一年见一次、电话里的沉默',
  二胎: '争宠、姐姐让弟弟、突然的通知、房产证写谁',
  父母离异: '跟谁过、改口叫人、两个家之间的行李、监护权判决书',
  代际沟通: '工作选择、相亲、听不懂的话、被拉进家族群',
  返乡: '老房子、发小、留下的和走了的、村口的告示栏',
  催婚: '年夜饭、亲戚围攻、租个对象回家、母亲的相亲安排',
  家暴阴影: '父亲的拳头、母亲的沉默、报警后又后悔、邻居的装作没听见',
  赡养: '三兄妹分摊医药费、谁去陪床、老房拆迁、轮流接母亲',
  遗产纠纷: '一份没签字的遗嘱、兄弟翻脸、老宅的房契、公证处排队',
  重男轻女: '学费给弟弟、嫁妆、过年不上桌、姐姐的录取通知书被压下',
  单亲妈妈: '兼职到半夜、家长会、孩子问爸爸在哪、幼儿园的亲子活动',

  异地恋: '火车票、视频通话的时差、谁先提分手、攒下来的车票',
  初恋: '同桌、递纸条、一起值日、毕业那天没说出口',
  初入社会: '实习被使唤、第一份工资、房租占一半、试用期的第六个月',
  身份焦虑: '户口、学历、口音、穿什么、第一次进高档场所',
  容貌焦虑: '镜子、美颜、被别人拍、滤镜卸了之后',
  社交恐惧: '饭局、敬酒、群聊、团建、接电话前的深呼吸',
  友情破裂: '借钱、抢同一个机会、说漏嘴、共同朋友的站队',
  辍学: '南下打工、同学录、不敢参加同学会、工牌和校徽',
  'gap year': '空出来的一年、父母的不理解、旅行还是躺着、简历上的空档',
  追星: '抢票、应援、被说不务正业、见面会散场后的地铁',
  电竞: '青训、退役、家里觉得不务正业、手伤和年龄上限',

  外卖骑手: '超时扣款、差评、雨天爆单、电梯等不到、投诉罚单',
  租房: '中介费、押一付三、合租矛盾、半夜搬走、涨租',
  'AI 换脸': '被造谣的视频、自证、报警后平台下架、家人也不信',
  网络暴力: '热搜、私信、截图外传、注销账号也躲不掉',
  老龄化: '独居、一堆药盒、走丢、智能机不会用、敲门声',
  城乡差异: '回不去的家、城市户口、学籍、过年的人才流动',
  医闹: '值班室、调解、一次误诊的代价、监控死角',
  裁员: '工位清空、竞业协议、房贷、赔偿谈不拢',
  直播带货: '假货、退货率、一屋子样品、下播后的核算',
  电信诈骗: '一个电话、转账、报警后的追讨、卡被冻结',
  摆摊: '城管、下雨天、收摊后的账、被同行排挤',
  网约车: '夜班、乘客吐车上、平台罚单、油箱和里程',

  乡村振兴: '驻村、合作社、滞销的果子、第一笔分红',
  非遗传承: '老手艺没人学、收徒、上电视、工艺和市场的拉锯',
  大国工匠: '一个零件的公差、徒弟的手、评奖前的返工',
  抗洪救灾: '堤坝、沙袋、转移群众、堵口子、睡在大堤上',
  戍边军人: '哨所、巡逻、家书、探亲、退伍那天',
  扶贫干部: '入户、建档立卡、摘帽那一刻、被村民堵门',
  社区治理: '业委会、物业、一次停电引发的联合、老旧小区加装电梯',
  快递下乡: '代收点、取件码、老人的第一个快递、最后一公里',
  老兵: '军功章、老战友的葬礼、一次迟到、烈士陵园的名单',
  进城务工: '工棚、欠薪、孩子转学进城、出租屋的厨房',

  悬疑: '一个说漏嘴的细节、反复出现的物件、时间线上的缺口',
  科幻: '一项技术改变了日常、代价、被改变的亲密关系',
  恐怖: '熟悉的空间不对了、声音先到、看不见的东西',
  喜剧: '一个误会、一个不合时宜的人、越描越黑',
  犯罪: '一次侥幸、越陷越深、还差最后一步',
  奇幻: '一条规则的例外、一次交换、代价迟到',
  惊悚: '密闭空间、逐渐缩短的时间、人数对不上',
  谍战: '一次接头失败、双重身份、同志的证明、电台静默',
  武侠: '一个门派的规矩、复仇与传承、收徒的标准',
  灾难: '一次预警、逃生路上的人性选择、物资分配',

  伪纪录片: '对着镜头解释、素材带、采访、字幕卡、关机键',
  一镜到底: '跟着一个人走完一层楼、穿过走廊、进电梯、推开门',
  无对白: '手上的活、脚步、呼吸、门响、远处的声音',
  多屏: '同一时刻的几件事、不同人的手机屏幕、监控画面',
  固定机位: '一台机不动的长镜头、画面外的声音、构图的等待',
  黑白: '用光影代替色彩、高反差、颗粒',
  单角色: '全程一个人、独白和动作撑住、和不在场的人对话',
  循环结构: '同一个场景反复出现、每次差一点、第几次会不一样',

  // AI 短剧热门：实拍要钱要美术要特效，AI 里一句话就有。学生零预算拍大场面全靠这些。
  玄幻修仙: '宗门大比、灵力枯竭、师徒反目、雷劫渡境、秘境夺宝',
  末日丧尸: '围城、物资清点、逃亡路上的人、安全区审核、第一声枪响',
  怪兽灾祸: '巨兽登陆、气象灾难、避难所、广播里的倒计时、桥断了',
  科幻机甲: '外骨骼第一次启动、义体排斥、星际货运、机甲执照考试',
  民国奇情: '戏班、商会、旗袍铺、军阀过境、一封迟到二十年的电报',
  重生复仇: '回到出事那天早上、清算名单、迟到的证据、没人信他',
  系统流: '眼前弹出只有他能看见的框、任务失败的惩罚、奖励到账的提示',
  豪门恩怨: '认亲、遗嘱晚宴、争产、真假千金、一份亲子鉴定',
  悬疑探案: '密室、连环案、审讯室的沉默、监控缺失的那七分钟',
  时间循环: '同一天重来、每次死法不同、没人记得、只有他攒下线索',
  盗墓探险: '下斗、机关、分金定穴、蜡烛灭了、粽子的动静',
  西部公路: '荒漠、追车、路边旅店、搭车人、最后一箱水'
};


/** 风格偏向作者表达，而不是商业爽感 */
export const STYLES = [
  '写实克制', '类型化、节奏强', '诗意/文艺', '轻喜剧', '冷峻压抑', '温暖治愈'
];

/**
 * 用途：决定默认篇幅，也决定模型"往哪个方向使劲"。
 * 学生的真实场景从课堂练习一直到毕业作品，规矩各不相同。
 */
export const PURPOSES = [
  {
    id: '作业',
    label: '课程作业',
    hint: '片段练习，老师看的是人物目标和场面调度',
    type: '片段练习',
    count: 3,
    spec: '课堂作业：篇幅短，重点在人物目标和一场戏的调度，不追求复杂情节，场景一到两个就够',
    beats: [
      '把一个具体处境直接摆到台面上，不铺垫背景、不人物自我介绍',
      '冲突升级：主角用最省事的办法处理，结果把事情弄得更糟',
      '代价兑现，用一个具体动作收场，不总结不升华'
    ]
  },
  {
    id: '短片',
    label: '短片作业',
    hint: '5 分钟，能讲完一个完整的转折',
    type: '5分钟短片',
    count: 5,
    spec: '短片作业：约 5 分钟，场景必须自己借得到，主要人物不超过 4 个，避开夜外景和大场面',
    beats: [
      '激励事件：打破日常的那件事。不要先拍天空、云、延时',
      '第一次行动：把目标说清楚，别让他顺利',
      '中点：新信息进来，事情和他想的不一样',
      '最低点：他什么都做不了。别让素人哭',
      '决定：他想清楚自己真正要什么',
      '结尾画面：停在动作或空镜上，不升华'
    ]
  },
  {
    id: '比赛',
    label: '短视频比赛',
    hint: '1–3 分钟竖屏，前 3 秒定生死',
    type: '竖屏短剧',
    count: 3,
    spec: '短视频比赛：1–3 分钟竖屏，前 3 秒必须抓住人，结尾要有一个记得住的点，全片只讲一件事',
    beats: [
      '开场钩子（0–5 秒）：一个反常画面或一句抓人的话。不要先看天空云，不要品牌片花',
      '痛点场景（5–30 秒）：一个具体的小麻烦，越具体越好',
      '升级（30–60 秒）：事情往更糟的方向去，主角的省事办法失效',
      '反转（60 秒–2 分钟）：一个意想不到的角度，但要在前面埋过线索',
      '记忆点（结尾）：一个评委三天后还记得的画面或台词。全片只讲一件事'
    ]
  },
  {
    id: '期末',
    label: '期末 / 毕业作品',
    hint: '10–15 分钟，人物弧线要完整',
    type: '10分钟短片',
    count: 10,
    spec: '期末或毕业作品：10–15 分钟，主线要完整，可以带一条副线，最后必须收干净',
    beats: [
      '激励事件：一次不能装作没看见的意外',
      '跨过门槛：主角做了选择，回不去了',
      '第一次失败：他用旧办法解决新问题，失败',
      '中点：虚假胜利或虚假失败，赌注拉高',
      '副线咬合：副线在这一刻反过来影响主线',
      '最低点：他失去了最重要的东西',
      '决定：想清楚真正要的是什么',
      '高潮：用前面积累的东西解决，代价兑现',
      '副线收束：副线人物给出他的答案',
      '结尾画面：不总结，留一样变了的东西'
    ]
  },
  {
    id: '自创',
    label: '自主创作',
    hint: '按自己的来，形式只决定篇幅',
    type: '15分钟短片',
    count: 13,
    spec: '',
    beats: [
      '激励事件：打破日常的那件事',
      '主角行动：一个空间一场戏',
      '第一次失败：别让他顺利',
      '中点：事情和他想的不一样',
      '最低点：他什么都做不了',
      '决定：想清楚真正要什么',
      '行动：一个具体动作',
      '收束前的最后一推：前面埋的都在这时候兑现',
      '代价',
      '结尾画面：有余味，不升华'
    ]
  }
];

export const DEFAULT_SETTINGS = {
  apiKey: '',
  // 默认走本机代理（server.js 的 /api/chat），避免浏览器直连被 CORS 拦。
  // 想直连也可以把这里改成完整的 https 地址。
  apiBase: '/api/chat',
  // v3.4.2 教室模式：填教室码后 AI 请求走教室大配额池（全班共享），解决"同一 WiFi 集体限流"
  classroomCode: '',
  // glm-5.3-flash 是同系列最新版，比 glm-4-flash 的格式稳定性明显好。
  // 它是"始终思考"的推理模型，请求会带 reasoning_effort=low 把思考压到最小。
  model: 'glm-5.3-flash',
  temperature: 0.85,
  defaultType: '5分钟短片',
  wordsPerSecond: 4.5,
  manuscriptSize: 16,
  /** 生成后自检不达标，自动再改一版（多花一次调用，换来开箱就能用） */
  autoRewrite: true,
  /** 写作套路（技能包 id）。'auto' = 不加额外规则 */
  skillPack: 'auto',
  /** 编剧技能（system 级技能包 id，js/skills.js）。'standard' = 只用基础人设 */
  scriptSkill: 'standard',
  /** Pexels 的 Key：填了成片页才有「实拍素材」。免费注册，不填不影响其它功能 */
  stockKey: '',
  /**
   * 正文 AI 锁（2026-12-15）：开着时 AI 续写结果只能看和复制，不能一键写进正文。
   * 依据：教育部《中小学生人工智能素养框架（2026年版）》要求「明确人机分工边界，
   * 不把关键判断和最终决策交给人工智能」；写正文是作业要考察的能力。
   * 默认开——教学场景宁可多一道手续，不能让代写变成默认行为。
   */
  aiLock: true
};

const LEGACY_API_BASE = 'https://open.bigmodel.cn/api/paas/v4/chat/completions';
/** 曾经用过的默认模型名，见到就升级到当前默认 */
const OLD_DEFAULT_MODELS = ['glm-4-flash', 'glm-4-flash-250414'];

export const state = {
  scripts: [],
  materials: [],
  todos: [],
  memos: [],
  polishDocs: [],
  storyboards: [],
  imports: [],
  annotations: [],
  settings: { ...DEFAULT_SETTINGS },
  genDraft: null,
  // 当前正在生成或编辑的剧本（也可以是尚未入库的草稿），供模型调用层取题材上下文
  currentScript: null,
  writeLog: {},
  aiDown: false,
  aiDownAt: 0,
  aiLastError: null,
  storageOk: true,
  ready: false
};

export function unitLabel(type) {
  return UNIT_LABEL[type] || '场';
}

/* ---------------- 启动 ---------------- */
export async function boot() {
  const [scripts, materials, todos, memos, polishDocs, storyboards, imports, annotations, metaRows] = await Promise.all([
    db.all('scripts'), db.all('materials'), db.all('todos'),
    db.all('memos'), db.all('polishDocs'), db.all('storyboards'), db.all('imports'),
    db.all('annotations'), db.all('meta')
  ]);

  state.scripts = scripts || [];
  state.materials = materials || [];
  state.todos = todos || [];
  state.memos = memos || [];
  state.polishDocs = polishDocs || [];
  state.storyboards = storyboards || [];
  state.imports = imports || [];
  state.annotations = annotations || [];
  state.settings = { ...DEFAULT_SETTINGS };

  const metaMap = new Map((metaRows || []).map(r => [r.id, r.value]));
  if (metaMap.get('settings')) Object.assign(state.settings, metaMap.get('settings'));
  // 老版本存进来的 Key 可能带着引号（粘贴事故），启动时就洗干净
  state.settings.apiKey = cleanKey(state.settings.apiKey);
  state.genDraft = metaMap.get('genDraft') || null;
  state.currentScript = null;
  state.writeLog = metaMap.get('writeLog') || {};
  // 「上次为什么没连上」要跨刷新存活：用户在生成页撞了错，惯常动作是刷新一次
  state.aiLastError = metaMap.get('ai:lastError') || null;

  // 老版本存的是直连地址，迁移到本机代理，避免被 CORS 拦
  if (!state.settings.apiBase || state.settings.apiBase === LEGACY_API_BASE) {
    state.settings.apiBase = '/api/chat';
  }

  // 早期默认模型质量不稳（实测人味 4.7，格式错误率 50%），升级到 glm-5.3-flash。
  // 只动这两个旧默认值；用户自己填过别的模型就不碰。
  if (OLD_DEFAULT_MODELS.includes(state.settings.model)) {
    state.settings.model = DEFAULT_SETTINGS.model;
    // 写回去，免得每次启动都做一次无用迁移
    await setMeta('settings', { ...state.settings });
  }

  state.ready = true;

  // 存储探针：能写能读才算真的可用（无痕/被禁用时这里会失败）
  try {
    const probe = { id: 'storage-probe', value: Date.now() };
    await db.put('meta', probe);
    const back = await db.get('meta', 'storage-probe');
    state.storageOk = !!back && back.value === probe.value;
  } catch {
    state.storageOk = false;
  }
}

/* ---------------- 键值 ---------------- */
export async function setMeta(id, value) {
  await db.put('meta', { id, value });
}

export async function getMeta(id) {
  const row = await db.get('meta', id);
  return row ? row.value : null;
}

/**
 * 把用户粘进来的 Key 收拾干净。
 *
 * 重点是把**首尾的引号**剥掉：从文档、JSON、聊天记录里复制 Key 时，
 * 经常连引号一起粘进来（"a898....QOCmnZ"）。以前只 trim() 去空白，
 * 引号会原样发给上游，回来就是一个 401「身份验证失败」——
 * 而用户明明复制对了，只会更困惑。这类事故占"Key 不被认可"的大头。
 *
 * 放在 store 里而不是 ai.js：存档时就洗干净，后面所有读取方拿到的都是干净的，
 * 不必每处各自记得 trim。
 */
export function cleanKey(raw) {
  let k = String(raw == null ? '' : raw).trim();
  // 成对的中英文引号、反引号都剥掉；只剥最外面一层，Key 本身的内容不动。
  // 开引号和闭引号分开列：中文的“”是两个不同字符，用 \1 反引用匹配不到。
  for (let i = 0; i < 2; i++) {
    const m = k.match(/^(["'`‘“])([\s\S]*)(["'`’”])$/);
    if (m && m[2]) k = m[2].trim();
    else break;
  }
  // 中间不小心带的换行/制表符也去掉（长 Key 在窄输入框里被软换行，复制时就带了）
  return k.replace(/[\r\n\t]+/g, '');
}

export async function saveSettings(patch) {
  if (patch && 'apiKey' in patch) patch.apiKey = cleanKey(patch.apiKey);
  Object.assign(state.settings, patch);
  await setMeta('settings', { ...state.settings });
}

/* ---------------- 剧本 ---------------- */
export function newScript(patch = {}) {
  const now = Date.now();
  return {
    id: uid('script'),
    title: '未命名剧本',
    type: state.settings.defaultType || '短片',
    genres: [],
    logline: '',
    characters: '',
    conflict: '',
    ending: '',
    style: '',
    outline: [],
    outlineRaw: '',
    episodes: [],
    createdAt: now,
    updatedAt: now,
    ...patch
  };
}

export function newEpisode(title = '') {
  return { id: uid('ep'), title, content: '', createdAt: Date.now(), updatedAt: Date.now() };
}

export function getScript(id) {
  return state.scripts.find(s => s.id === id) || null;
}

export function sortedScripts() {
  return [...state.scripts].sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function saveScript(script) {
  script.updatedAt = Date.now();
  const i = state.scripts.findIndex(s => s.id === script.id);
  if (i >= 0) state.scripts[i] = script;
  else state.scripts.unshift(script);
  await db.put('scripts', script);
  // 过程证据链：每次保存自动留痕，学生无感知、不可编辑。
  // 不 await——留证不能拖慢保存；失败也不影响存盘。
  snapshot(script).catch(() => {});
  return script;
}

export async function deleteScript(id) {
  state.scripts = state.scripts.filter(s => s.id !== id);
  if (state.currentScript && state.currentScript.id === id) state.currentScript = null;
  await db.del('scripts', id);
}

/* ---------------- 今日计划 ---------------- */
export function planTodos() {
  const today = todayKey();
  return state.todos
    .filter(t => !t.done || t.date === today)
    .sort((a, b) => (a.done ? 1 : 0) - (b.done ? 1 : 0) || a.createdAt - b.createdAt);
}

export async function addTodo(text) {
  const t = { id: uid('todo'), text: String(text).trim(), done: false, date: todayKey(), createdAt: Date.now() };
  if (!t.text) return null;
  state.todos.push(t);
  await db.put('todos', t);
  return t;
}

export async function toggleTodo(id) {
  const t = state.todos.find(x => x.id === id);
  if (!t) return;
  t.done = !t.done;
  t.doneAt = t.done ? Date.now() : null;
  if (t.done) t.date = todayKey();
  await db.put('todos', t);
}

export async function deleteTodo(id) {
  state.todos = state.todos.filter(t => t.id !== id);
  await db.del('todos', id);
}


/* ---------------- 备忘 ---------------- */
export function recentMemos(n = 6) {
  return [...state.memos].sort((a, b) => b.createdAt - a.createdAt).slice(0, n);
}

export async function addMemo(text) {
  const m = { id: uid('memo'), text: String(text).trim(), createdAt: Date.now() };
  if (!m.text) return null;
  state.memos.push(m);
  await db.put('memos', m);
  return m;
}

export async function deleteMemo(id) {
  state.memos = state.memos.filter(m => m.id !== id);
  await db.del('memos', id);
}

/* ---------------- 素材 ---------------- */

export async function saveMaterial(mat) {
  const isNew = !mat.id;
  const now = Date.now();
  const row = {
    id: mat.id || uid('mat'),
    cat: mat.cat || '人物',
    name: (mat.name || '').trim() || '未命名',
    body: mat.body || '',
    tags: mat.tags || [],
    // 出处只对"现成素材"有值；用户自己写的素材留空
    source: mat.source || '',
    // 记住来自内置库哪一条，用来判断"已加入"，也方便以后回溯
    presetId: mat.presetId || '',
    createdAt: mat.createdAt || now,
    updatedAt: now
  };
  const i = state.materials.findIndex(m => m.id === row.id);
  if (i >= 0) state.materials[i] = row;
  else state.materials.unshift(row);
  await db.put('materials', row);
  return { row, isNew };
}

/** 内置库里已经加过的那批 presetId，用来把按钮标成"已加入" */
export function adoptedPresetIds() {
  return new Set(state.materials.map(m => m.presetId).filter(Boolean));
}

/**
 * 批量加入现成素材。已加入的跳过，不重复写库。
 * 一条一条 await 是为了让 IndexedDB 的写事务不打架（实测并发 put 偶发丢记录）。
 */
export async function adoptPresets(presets) {
  const have = adoptedPresetIds();
  // 除了 presetId，同名同分类也跳过：旧备份里没有 presetId，靠这一条防止重复
  const sameName = new Set(state.materials.map(m => `${m.cat}::${m.name}`));
  let added = 0, skipped = 0;
  for (const p of presets) {
    const key = `${p.cat}::${p.name}`;
    if (have.has(p.id) || sameName.has(key)) { skipped++; continue; }
    await saveMaterial(toMaterial(p));
    have.add(p.id);
    sameName.add(key);
    added++;
  }
  return { added, skipped };
}

/**
 * 把一条改过的素材还原成内置原版。
 * 保留原来的 id 和创建时间——素材可能正被某个剧本引用着，换 id 会把引用打断。
 */
export async function restorePreset(id) {
  const row = state.materials.find(m => m.id === id);
  if (!row || !row.presetId) return null;
  const src = presetById(row.presetId);
  if (!src) return null;   // 内置库里已经没有这一条了
  const fresh = toMaterial(src);
  await saveMaterial({ ...fresh, id: row.id, createdAt: row.createdAt });
  return src;
}

/** 这条素材和内置原版是不是已经有差别（用来决定要不要显示"还原"） */
export function isPresetModified(mat) {
  if (!mat || !mat.presetId) return false;
  const src = presetById(mat.presetId);
  if (!src) return false;
  const fresh = toMaterial(src);
  return mat.name !== fresh.name ||
    mat.body !== fresh.body ||
    mat.cat !== fresh.cat ||
    (mat.source || '') !== fresh.source;
}

export async function deleteMaterial(id) {
  state.materials = state.materials.filter(m => m.id !== id);
  await db.del('materials', id);
}

export function materialCounts() {
  const counts = { 全部: state.materials.length };
  for (const c of MATERIAL_CATS) counts[c] = 0;
  for (const m of state.materials) counts[m.cat] = (counts[m.cat] || 0) + 1;
  return counts;
}

/* ---------------- 润色稿 ---------------- */
export async function savePolishDoc(doc) {
  const now = Date.now();
  const row = { ...doc, id: doc.id || uid('polish'), createdAt: doc.createdAt || now, updatedAt: now };
  const i = state.polishDocs.findIndex(d => d.id === row.id);
  if (i >= 0) state.polishDocs[i] = row;
  else state.polishDocs.unshift(row);
  await db.put('polishDocs', row);
  return row;
}

export async function deletePolishDoc(id) {
  state.polishDocs = state.polishDocs.filter(d => d.id !== id);
  await db.del('polishDocs', id);
}

/* ---------------- 分镜表 ---------------- */
export async function saveStoryboard(sb) {
  const now = Date.now();
  const row = { ...sb, id: sb.id || uid('sb'), createdAt: sb.createdAt || now, updatedAt: now };
  const i = state.storyboards.findIndex(x => x.id === row.id);
  if (i >= 0) state.storyboards[i] = row;
  else state.storyboards.unshift(row);
  await db.put('storyboards', row);
  return row;
}

export async function deleteStoryboard(id) {
  state.storyboards = state.storyboards.filter(x => x.id !== id);
  await db.del('storyboards', id);
}

/* ---------------- 精读批注 ---------------- */
export async function saveAnnotation(row) {
  const now = Date.now();
  const rec = { ...row, id: row.id || uid('anno'), createdAt: row.createdAt || now, updatedAt: now };
  const i = state.annotations.findIndex(x => x.id === rec.id);
  if (i >= 0) state.annotations[i] = rec;
  else state.annotations.unshift(rec);
  await db.put('annotations', rec);
  return rec;
}

export async function deleteAnnotation(id) {
  state.annotations = state.annotations.filter(x => x.id !== id);
  await db.del('annotations', id);
}

export function sortedAnnotations() {
  return [...state.annotations].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
}

/* ---------------- 写作字数 ---------------- */
/**
 * 记一笔"今天写了多少字"。
 * 只统计正增长的部分（删改不算），用于首页的本周进度。
 */
export async function addWriteChars(n) {
  const delta = Number(n) || 0;
  if (delta <= 0) return;
  const k = todayKey();
  state.writeLog[k] = (state.writeLog[k] || 0) + delta;
  // 清掉 60 天前的记录，别让 meta 无限长
  const cutoff = Date.now() - 60 * 86400e3;
  for (const day of Object.keys(state.writeLog)) {
    const t = new Date(day + 'T00:00:00').getTime();
    if (Number.isFinite(t) && t < cutoff) delete state.writeLog[day];
  }
  await setMeta('writeLog', state.writeLog);
}

/** 最近 7 天累计字数 */
export function weeklyWords() {
  let sum = 0;
  const now = new Date();
  for (let i = 0; i < 7; i++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    const p = n => String(n).padStart(2, '0');
    const key = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
    sum += state.writeLog[key] || 0;
  }
  return sum;
}

/* ---------------- 摘要 ---------------- */
export function summary() {
  const scripts = sortedScripts();
  const now = Date.now();
  const weekAgo = now - 7 * 86400e3;
  const recentMaterials = state.materials.filter(m => m.createdAt > weekAgo).length;
  const lastScript = scripts[0] || null;
  return {
    scriptCount: state.scripts.length,
    lastScript,
    polishCount: state.polishDocs.length,
    storyboardCount: state.storyboards.length,
    annotationCount: state.annotations.length,
    materialCount: state.materials.length,
    recentMaterials,
    importCount: state.imports.length,
    unusedImports: state.imports.filter(x => !x.savedAs).length,
    weeklyWords: weeklyWords(),
    counts: materialCounts()
  };
}

/* ---------------- 备份 ---------------- */
/* ---------------- 导入的材料 ---------------- */

export async function saveImport(rec) {
  const row = { id: uid('imp'), createdAt: Date.now(), ...rec };
  state.imports.unshift(row);
  await db.put('imports', row);
  return row;
}

export async function updateImport(id, patch) {
  const row = state.imports.find(x => x.id === id);
  if (!row) return null;
  Object.assign(row, patch);
  await db.put('imports', row);
  return row;
}

export async function deleteImport(id) {
  state.imports = state.imports.filter(x => x.id !== id);
  await db.del('imports', id);
}

export async function clearImports() {
  state.imports = [];
  await db.clear('imports');
}

export function sortedImports() {
  return [...state.imports].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
}
export async function exportBackup() {
  const meta = await db.all('meta');
  // 备份文件是会被分享、传网盘、发群里的东西，API Key 绝不能跟着走。
  // 导入时若备份里没有 Key，会保留本机原来那把（见 importBackup）。
  const safeMeta = (meta || []).map(r => {
    if (r.id !== 'settings') return r;
    const s = { ...r.value };
    delete s.apiKey;
    return { ...r, value: s };
  });

  // v3.4.2：作业中心数据（教学模式）存 localStorage，一并纳入备份——
  // 评委必问"学生浏览器清数据怎么办"，答案必须覆盖全部数据而非只有剧本。
  const hwBackup = {};
  for (const k of ['studio:hw:teacher', 'studio:hw:student', 'studio:hw:growth', 'studio:hw:role']) {
    const v = localStorage.getItem(k);
    if (v !== null) hwBackup[k] = v;
  }

  const data = {
    app: 'script-studio',
    version: 1,
    exportedAt: new Date().toISOString(),
    stores: {
      meta: safeMeta,
      scripts: await db.all('scripts'),
      materials: await db.all('materials'),
      todos: await db.all('todos'),
      memos: await db.all('memos'),
      polishDocs: await db.all('polishDocs'),
      storyboards: await db.all('storyboards'),
      imports: await db.all('imports'),
      annotations: await db.all('annotations')
    },
    hw: hwBackup
  };
  // 导出本身要记一笔，首页据此判断"多久没备份了"
  await setMeta('lastBackupAt', Date.now());
  return JSON.stringify(data, null, 2);
}

/**
 * id 清洗（安全审计 P2-1）：row.id 会成为 IndexedDB 的 key，也会被各视图
 * 直接插进 data-id="…" 等 HTML 属性（续写页 scriptItems、首页计划、素材库
 * 卡片等渲染点）。备份文件是从外部进来的 JSON，恶意 id（引号、尖括号、
 * 超长串）会一路走到渲染层。这里只放行 [a-zA-Z0-9_-]，不合法的一律换成
 * 新生成的 uid——数据侧清洗一处，全部渲染点受益。
 */
const BACKUP_ID_OK = /^[a-zA-Z0-9_-]{1,64}$/;

function cleanBackupRow(row) {
  if (!row || typeof row !== 'object') return row;
  if (typeof row.id === 'string' && BACKUP_ID_OK.test(row.id)) return row;
  return { ...row, id: uid('imp') };
}

/**
 * 校验备份文件，返回可安全写入的数据。
 * 关键：任何不认识的表名都必须被挡在这里，不能等到写库时才炸——
 * 否则前面的表已被覆盖、后面的表写不进去，用户会看到"导入失败"但数据已经改了一半。
 */
export function sanitizeBackup(raw) {
  let data;
  try { data = JSON.parse(raw); } catch { throw new Error('文件不是有效的备份（JSON 解析失败）'); }
  if (!data || data.app !== 'script-studio' || !data.stores || typeof data.stores !== 'object') {
    throw new Error('这不是剧作间的备份文件');
  }

  const known = new Set(db.STORES);
  const stores = {};
  const ignored = [];

  for (const [name, rows] of Object.entries(data.stores)) {
    if (!known.has(name)) { ignored.push(name); continue; }
    if (!Array.isArray(rows)) { ignored.push(name + '(非数组)'); continue; }
    stores[name] = rows.map(cleanBackupRow);
  }

  if (!Object.keys(stores).length) throw new Error('备份文件里没有可恢复的数据表');

  return { stores, ignored, exportedAt: data.exportedAt || '', hw: (data.hw && typeof data.hw === 'object') ? data.hw : null };
}

export async function importBackup(raw) {
  const { stores, ignored, hw } = sanitizeBackup(raw);

  const prevKey = state.settings.apiKey;
  const prevModel = state.settings.model;

  // 清空前先做一次全库快照，任何一步失败就整体回滚
  const snapshot = {};
  for (const name of db.STORES) snapshot[name] = await db.all(name);

  try {
    for (const name of Object.keys(stores)) {
      await db.clear(name);
      if (stores[name].length) await db.putMany(name, stores[name]);
    }
  } catch (e) {
    for (const name of db.STORES) {
      await db.clear(name);
      if (snapshot[name] && snapshot[name].length) await db.putMany(name, snapshot[name]);
    }
    throw new Error('导入过程中出错，已回滚到导入前的数据');
  }

  await boot();

  // 备份里没带 Key（或换了台电脑）时，保留本机原来配好的 Key，免得还要重填
  if (!state.settings.apiKey && prevKey) {
    await saveSettings({ apiKey: prevKey, model: state.settings.model || prevModel });
  }

  // v3.4.2：作业中心数据（localStorage）一并恢复
  if (hw && typeof hw === 'object') {
    for (const [k, v] of Object.entries(hw)) {
      try { localStorage.setItem(k, String(v)); } catch { /* 单键失败不阻断 */ }
    }
  }
  return { ignored };
}

export async function wipeAll() {
  await db.clearEverything();
  state.scripts = [];
  state.materials = [];
  state.todos = [];
  state.memos = [];
  state.polishDocs = [];
  state.storyboards = [];
  state.genDraft = null;
  state.settings = { ...DEFAULT_SETTINGS };
}

/* ---------------- 每日自动快照（P2，2026-11-22） ----------------
 * 测试用户最大的顾虑是"清缓存丢稿"。手动导出之外，再给一层机器兜底：
 * 每天首次打开时把全库 JSON 存进 meta 一条，环形保留最近 7 份。
 * 恢复入口在设置页「数据管理」。
 */
const SNAP_KEEP = 7;
const snapKey = d => 'snap:' + `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;

export async function autoSnapshot() {
  const today = snapKey(new Date());
  try {
    if (await getMeta(today)) return false; // 今天已经拍过，不再重复
    const json = await exportBackup();
    await setMeta(today, json);
    await pruneSnapshots();
    return true;
  } catch { /* 快照失败不打扰用户（手动导出仍在） */ return false; }
}

export async function pruneSnapshots() {
  try {
    const keys = [];
    for (let i = 0; i < 30; i++) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      keys.push(snapKey(d));
    }
    // 只删"30 天窗口内但超出保留数"的；更老的快照 key 理论上不存在
    for (const k of keys.slice(SNAP_KEEP)) await db.del('meta', k);
  } catch { /* ignore */ }
}

export async function listSnapshots() {
  const out = [];
  for (let i = 0; i < 30; i++) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const k = snapKey(d);
    try {
      const v = await getMeta(k);
      if (v) out.push({ key: k, date: d.toLocaleDateString('zh-CN') });
    } catch { /* ignore */ }
  }
  return out;
}

export async function restoreSnapshot(key) {
  const json = await getMeta(key);
  if (!json) throw new Error('快照不存在');
  return importBackup(json);
}
