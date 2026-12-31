/**
 * 写作套路（技能包）
 *
 * 这些条目不是拍脑袋编的，是把几个编剧 / 写作 skill 的方法论压成
 * 能直接塞进提示词的短句——页面上不出现 "skill" 字样，用户只看到「套路」：
 *
 * - screenwriting-mastermethod：三幕节拍、want≠need、每场必须有转折
 * - scene-sequencing（Dwight Swain）：Goal→Conflict→Disaster / Reaction→Dilemma→Decision
 * - 短剧系列 skill：前 3 秒给冲突、每 30 秒一个反转、集尾留钩
 * - humanizer-zh / laoke-humanizer-pro：去总结腔、去排比、具体名词动词
 *
 * 为什么写成"规则列表"而不是长模板：模型对 5 条以内的硬规则遵守得最好，
 * 一长段风格描述它只会抄形容词。
 */
export const SKILL_PACKS = [
  {
    id: 'auto',
    name: '默认（按形式自选）',
    note: '不额外加规则，按剧本形式自己找节奏',
    rules: []
  },
  {
    id: 'three-act',
    name: '三幕商业片',
    note: '有明确中点和高潮，适合 5–15 分钟短片',
    rules: [
      '四分之一处必须出现激励事件：打破日常，主角跨过去就回不来了',
      '中点给"虚假胜利"或"虚假失败"，把赌注抬高一档',
      '四分之三处是最低点：主角失去最重要的东西，不能靠运气翻盘',
      '高潮必须用前面埋过的道具、台词或信息解决，代价当场兑现',
      '主角"想要的"和"需要的"不能是同一件事：结尾让他拿到需要的，失去想要的'
    ]
  },
  {
    id: 'scene-sequel',
    name: '场景节奏',
    note: '每场都在推进，适合中长篇和连载',
    rules: [
      '每场按 目标→阻碍→结果 走，结果只许三种：拿到了但多出新麻烦 / 没拿到还更糟 / 没拿到得再试',
      '同一场里阻碍要升级：第二次比第一次狠，第三次必须逼主角做选择',
      '高强度场之后接一场短的反应戏（反应→纠结→决定），让人喘一口再上',
      '不要写"干净的成功"，那会杀掉下一场的张力',
      '进场和离场状态必须不一样：权力、信息、情感，至少变一样'
    ]
  },
  {
    id: 'human',
    name: '人味（反 AI 腔）',
    note: '专门治"仿佛/不禁/心中五味杂陈"',
    rules: [
      '情绪写成动作和物件，不写心理总结："他难过"要写成"他把碗放进水池，没洗"',
      '具体名词优先：不写"食物"，写"半凉的盒饭"；不写"交通工具"，写"末班公交"',
      '一句话只放一个意思，少用排比和三连句',
      '允许口语的省略、停顿和答非所问，人物不必把话说完整',
      '禁用词：仿佛、似乎、不禁、缓缓、空气中弥漫着、心中五味杂陈、这一刻他明白了'
    ]
  }
];

export const PACK_IDS = SKILL_PACKS.map(p => p.id);

export function packById(id) {
  return SKILL_PACKS.find(p => p.id === id) || SKILL_PACKS[0];
}

/**
 * 拼成提示词里的一段。默认套路返回空串——
 * 不要在提示词里留一句"按套路写"却没有套路，那只会让模型自由发挥。
 */
export function buildPackBlock(id) {
  const pack = packById(id);
  if (!pack.rules.length) return '';
  return [
    `【写作套路：${pack.name}】以下 ${pack.rules.length} 条是硬要求，和上面的格式冲突时格式优先：`,
    ...pack.rules.map((r, i) => `${i + 1}. ${r}`)
  ].join('\n');
}
