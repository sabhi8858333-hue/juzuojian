/**
 * 小词表。
 * 只服务于本地兜底：情绪基调、可复现的物件、节奏线索。
 * 不追求全，追求「判得住」——宁可少判，也不要乱判。
 */

/**
 * 情绪词 → 基调。
 * 一个词可能同时落在几个基调里，取命中次数最多的那个。
 */
export const EMO_LEX = {
  平静: ['坐着', '喝水', '吃饭', '洗碗', '看着', '沉默', '发呆', '点头', '嗯', '窗外', '收拾'],
  压抑: ['憋', '忍住', '没说话', '低头', '攥', '咬牙', '吞', '咽', '小声', '不敢'],
  焦虑: ['催', '赶', '看表', '来回走', '抖腿', '翻手机', '坐不住', '来不及', '排队'],
  悲伤: ['哭', '眼泪', '哽咽', '走了', '没了', '空', '遗', '最后一面', '骨灰', '坟'],
  愤怒: ['吼', '摔', '砸', '拍桌', '骂', '瞪', '指着', '滚', '凭什么'],
  恐惧: ['怕', '发抖', '躲', '黑', '锁门', '不敢看', '听见', '脚步', '喘'],
  喜悦: ['笑', '笑出声', '蹦', '抱', '请客', '庆祝', '终于', '太好了'],
  希望: ['试试', '再等等', '会有', '下次', '明天', '攒', '报名', '投'],
  绝望: ['算了', '没救了', '走投无路', '放弃', '来不及了', '再也不'],
  孤独: ['一个人', '独自', '空房间', '没人', '电话没人接', '背影'],
  信任: ['交给你', '相信我', '托付', '说好', '拉钩'],
  屈辱: ['跪', '道歉', '赔笑', '被指着', '低头认', '当众'],
  嫉妒: ['凭什么是他', '盯着', '比较', '酸', '不服'],
  复仇: ['报复', '等着', '还回来', '记账'],
  悬疑: ['不对劲', '少了一个', '谁', '为什么', '痕迹', '钥匙', '门没关'],
  释然: ['算了', '放下', '笑了一下', '松了口气', '走吧'],
  羞耻: ['脸红', '抬不起头', '躲开视线', '装作没看见'],
  惊讶: ['愣', '怔', '没想到', '突然', '一下'],
  渴望: ['想要', '盯着看', '伸手', '攒钱', '等'],
  厌恶: ['恶心', '嫌弃', '躲开', '皱眉', '脏']
};

/** 基调 → 极性，用于给情绪打正负 */
export const EMO_POLARITY = {
  平静: 'neutral', 压抑: 'negative', 焦虑: 'negative', 悲伤: 'negative',
  愤怒: 'negative', 恐惧: 'negative', 喜悦: 'positive', 希望: 'positive',
  绝望: 'negative', 孤独: 'negative', 信任: 'positive', 屈辱: 'negative',
  嫉妒: 'negative', 复仇: 'negative', 悬疑: 'neutral', 释然: 'positive',
  羞耻: 'negative', 惊讶: 'neutral', 渴望: 'positive', 厌恶: 'negative'
};

/**
 * 能在画面里被看见、并且可以「埋了再收」的物件。
 * 伏笔检测只认这类词，避免把普通名词也算成线索。
 */
export const OBJECT_LEX = [
  '钥匙', '手机', '照片', '信', '车票', '药', '烟', '打火机', '伞', '鞋',
  '杯子', '碗', '筷子', '饭盒', '保温杯', '书包', '笔记本', '笔', '耳机',
  '手表', '项链', '戒指', '眼镜', '口罩', '围巾', '外套', '钱包', '身份证',
  '录取通知书', '成绩单', '病历', '化验单', '合同', '欠条', '账本', '工资条',
  '镜子', '灯', '窗帘', '门', '窗', '楼梯', '电梯', '自行车', '电动车',
  '蛋糕', '泡面', '火腿肠', '苹果', '橘子', '牛奶', '咖啡', '酒', '红包',
  '猫', '狗', '鱼', '花', '树', '雨', '雪'
];

/** 情绪词的判定半径：一句里出现就算，不做句法分析 */
export function detectEmotions(text) {
  const t = String(text || '');
  const hits = new Map();
  for (const [core, words] of Object.entries(EMO_LEX)) {
    let n = 0;
    for (const w of words) {
      let idx = 0;
      while ((idx = t.indexOf(w, idx)) >= 0) { n++; idx += w.length; }
    }
    if (n) hits.set(core, n);
  }
  return hits;
}

/** 取最主导的基调；打平时偏向负性，因为学生作业里负性冲突更常见 */
export function dominantEmotion(text) {
  const hits = detectEmotions(text);
  if (!hits.size) return { core: '平静', polarity: 'neutral', hits: 0, all: hits };
  let best = null;
  for (const [core, n] of hits) {
    if (!best || n > best.n || (n === best.n && EMO_POLARITY[core] === 'negative')) best = { core, n };
  }
  return { core: best.core, polarity: EMO_POLARITY[best.core] || 'neutral', hits: best.n, all: hits };
}

/** 找出跨场重复出现的物件，作为伏笔候选 */
export function repeatObjects(sceneTexts) {
  const where = new Map();
  sceneTexts.forEach((text, i) => {
    for (const obj of OBJECT_LEX) {
      if (String(text || '').includes(obj)) {
        if (!where.has(obj)) where.set(obj, []);
        where.get(obj).push(i + 1);
      }
    }
  });
  return [...where.entries()]
    .filter(([, list]) => list.length >= 2)
    .map(([name, list]) => ({ name, scenes: list }))
    .sort((a, b) => b.scenes.length - a.scenes.length);
}
