/**
 * 镜头配方卡。
 *
 * 来源：video-shotcraft 的「镜头卡」思路——把运镜当成可复用的配方，
 * 每张卡只解决一件事，附上学生实拍时的命门（最容易做廉价的那一步）。
 * 卡片不是装饰：点一下会真的改掉这一镜的景别、运镜和备注。
 *
 * 字段：
 *   size   景别
 *   camera 运镜
 *   dur    建议时长（秒）
 *   use    什么时候用（一句话，写给人看）
 *   trap   命门：这一步做不到，效果就变成廉价炫技
 *   tags   筛选标签
 */

export const SHOT_SIZES = ['远景', '大全景', '全景', '中景', '中近景', '近景', '特写', '大特写'];

export const SHOT_CAMERAS = ['固定', '推', '拉', '摇', '移', '跟', '升降', '环绕', '手持', '甩', '变焦'];

export const SHOT_RECIPES = [
  {
    id: 'establish-wide', name: '定场全景', size: '全景', camera: '固定', dur: 4,
    use: '开场交代这是什么地方、人在哪儿，先让观众站稳',
    trap: '别一上来就推镜头。定场镜头的任务是"看清"，动了就看不清楚了',
    tags: ['开场', '信息']
  },
  {
    id: 'slow-push', name: '缓推', size: '中近景', camera: '推', dur: 6,
    use: '情绪一点点积累，观众不知不觉离人物更近',
    trap: '推得比观众感觉得到要慢。6 秒只推画面的一小半，推满就是廉价',
    tags: ['情绪', '对话']
  },
  {
    id: 'pull-out', name: '拉远留白', size: '中景', camera: '拉', dur: 7,
    use: '人物被空间吞掉：孤独、无力、说不出口',
    trap: '拉到最后要留出空，别拉到人还在画面正中。人越小，话越重',
    tags: ['情绪', '收尾']
  },
  {
    id: 'track-follow', name: '横移跟随', size: '中景', camera: '移', dur: 5,
    use: '跟着人走，一路把环境信息带出来',
    trap: '移速要跟人的步速一致。人快镜慢，画面会像拖拽',
    tags: ['信息', '过渡']
  },
  {
    id: 'handheld-follow', name: '手持跟拍', size: '中近景', camera: '跟', dur: 5,
    use: '紧张、混乱、来不及想',
    trap: '手持不等于乱晃。呼吸感来自小幅低频，不是一直抖',
    tags: ['情绪', '动作']
  },
  {
    id: 'locked-long', name: '固定长镜', size: '全景', camera: '固定', dur: 12,
    use: '不告诉观众看哪儿，让人自己在画面里找',
    trap: '长镜里必须有人物状态的变化（坐下、起身、走开），否则就是空转',
    tags: ['情绪', '对话']
  },
  {
    id: 'over-shoulder', name: '过肩', size: '中近景', camera: '固定', dur: 4,
    use: '对话场：让观众站在一方背后听',
    trap: '前后景都要有人。只有一个人是采访，不是对话',
    tags: ['对话']
  },
  {
    id: 'two-shot', name: '双人对称', size: '中景', camera: '固定', dur: 6,
    use: '两个人势均力敌，或者谁也不肯先退',
    trap: '对称要真的对称。桌角、门框、灯位歪一点，关系就读错了',
    tags: ['对话', '关系']
  },
  {
    id: 'high-low', name: '高低机位', size: '近景', camera: '固定', dur: 3,
    use: '谁高谁低，权力关系一眼看出',
    trap: '俯拍和仰拍不能同一场反复用，用两次就失效',
    tags: ['关系', '信息']
  },
  {
    id: 'prop-close', name: '特写道具', size: '特写', camera: '固定', dur: 3,
    use: '物件带信息：一张票、一把钥匙、缺口的杯子',
    trap: '特写的东西必须后面还有用。只特写不回收，观众会觉得被骗',
    tags: ['伏笔', '信息']
  },
  {
    id: 'eye-close', name: '大特写眼睛', size: '大特写', camera: '推', dur: 3,
    use: '情绪到临界点，话已经说不出来了',
    trap: '一场戏只用一次。眼睛用多了，观众就不看眼睛了',
    tags: ['情绪']
  },
  {
    id: 'empty-beat', name: '空镜停顿', size: '全景', camera: '固定', dur: 3,
    use: '让上一场的话落地，给观众一口气',
    trap: '空镜不是随便拍个天。要和刚才那场戏有物理联系（同一个窗、同一盏灯）',
    tags: ['过渡', '情绪']
  },
  {
    id: 'jump-cut', name: '跳切', size: '中近景', camera: '固定', dur: 2,
    use: '时间被压缩：同一件事重复做，人越来越焦躁',
    trap: '跳切之间的动作要连着，只差一点点。差太多就成穿帮',
    tags: ['节奏', '过渡']
  },
  {
    id: 'whip-pan', name: '甩镜转场', size: '中景', camera: '甩', dur: 1,
    use: '两个空间用一次真实的物理运动连起来',
    trap: '甩出去的方向要和下一个镜头入画方向一致，否则观众会晕',
    tags: ['转场']
  },
  {
    id: 'whip-cover', name: '遮挡转场', size: '中景', camera: '固定', dur: 2,
    use: '人物走过挡住镜头，借这个黑切到下一场',
    trap: '遮挡要真的挡满一帧。差一点就会露边',
    tags: ['转场']
  },
  {
    id: 'reverse', name: '反打', size: '近景', camera: '固定', dur: 3,
    use: '对话的另一侧，让观众看到听的人的反应',
    trap: '反打的机位必须和正打同侧。越到对面就是越轴',
    tags: ['对话']
  },
  {
    id: 'axis-break', name: '越轴（慎用）', size: '中景', camera: '固定', dur: 3,
    use: '关系翻转的那一瞬间，故意让观众迷失一下',
    trap: '全片只越一次。越两次，观众就不知道谁在哪儿了',
    tags: ['关系', '节奏']
  },
  {
    id: 'dolly-in', name: '慢速推轨', size: '全景', camera: '推', dur: 8,
    use: '进入某个空间，有一点仪式感',
    trap: '需要轨道或稳定器。手持假装推轨，一眼就露',
    tags: ['开场', '情绪']
  },
  {
    id: 'orbit', name: '环绕', size: '中景', camera: '环绕', dur: 6,
    use: '人物被围住，或者时间凝固在某一刻',
    trap: '环绕一圈里背景不能穿帮。学生片慎用，场地小很容易露',
    tags: ['情绪', '关系']
  },
  {
    id: 'top-wide', name: '俯拍大全', size: '远景', camera: '升降', dur: 5,
    use: '命运感、人很小、事情比人大',
    trap: '俯拍要有高度。楼梯间假俯拍，画面会扁',
    tags: ['收尾', '信息']
  },
  {
    id: 'low-angle', name: '低角度仰拍', size: '中景', camera: '固定', dur: 4,
    use: '压迫、英雄化、有人正在做决定',
    trap: '学生片慎用。仰拍配慢动作和音乐，是最典型的廉价',
    tags: ['关系']
  },
  {
    id: 'mirror', name: '镜子/反射', size: '中近景', camera: '固定', dur: 4,
    use: '自我审视，或者一个人有两副面孔',
    trap: '镜子里不能出现剧组。拍之前先清场',
    tags: ['关系', '信息']
  },
  {
    id: 'handheld-close', name: '手持特写', size: '特写', camera: '手持', dur: 2,
    use: '慌乱、失控、事情正在脱手',
    trap: '焦点要咬住。手持对焦跑了，观众看的是模糊不是紧张',
    tags: ['情绪', '动作']
  },
  {
    id: 'freeze-end', name: '停住收尾', size: '全景', camera: '固定', dur: 5,
    use: '停在一个动作上，不解释、不升华',
    trap: '停住之前那一秒要有人还在动。全静止就是定格照片',
    tags: ['收尾']
  }
];

export const RECIPE_TAGS = ['开场', '对话', '情绪', '关系', '信息', '伏笔', '转场', '节奏', '动作', '收尾', '过渡'];

export function recipeById(id) {
  return SHOT_RECIPES.find(r => r.id === id) || null;
}

/** 按标签筛卡；不传就全给 */
export function recipesByTag(tag) {
  if (!tag) return SHOT_RECIPES.slice();
  return SHOT_RECIPES.filter(r => r.tags.includes(tag));
}

/**
 * 把一张卡套到某个镜头上。
 * 只改「怎么拍」，不改「拍什么」——画面内容和台词是编剧/导演的判断，不能被卡片覆盖。
 */
export function applyRecipe(shot, recipe, opts = {}) {
  if (!shot || !recipe) return shot;
  shot.size = recipe.size;
  shot.camera = recipe.camera;
  if (opts.withDur) shot.dur = recipe.dur;
  const mark = `【${recipe.name}】`;
  const base = String(shot.note || '').replace(/【[^】]*】/g, '').trim();
  const tail = opts.keepNote && base ? ' ' + base : (opts.keepNote ? '' : recipe.trap);
  shot.note = (mark + (tail ? tail : '')).trim();
  shot.recipe = recipe.id;
  return shot;
}
