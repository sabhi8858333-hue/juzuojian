/**
 * 拍摄包导出。
 * 来自 screenwriting-mastermethod 的 student-competition 子模块：
 * 剧本定稿时附一张分工表写在第一页，是「死法 12」的直接解法；
 * 交片前的 12 条检查清单来自「死亡清单」。
 * 纯本地生成，不调用模型。
 */

/** 3–5 人学生团队分工表 */
const CREW_TABLE = `【团队分工】（剧本定稿时填好，每个人签字确认）

导演        1 人   现场说戏、盯表演、喊卡        可兼编剧
摄影        1 人   机内构图、灯光、跟焦          可兼后期
录音        1 人   挑杆麦、现场收音、环境音      可兼美术
美术/制片   1 人   场地、道具、演员协调、盒饭    可兼场记
后期        1 人   剪辑、调色、声音设计          可兼摄影

5 人最优配置：导演（兼编剧）/ 摄影（兼后期）/ 录音（兼美术）/ 制片（兼场记）/ 演员 1–2 人
3 人生存法则：导演兼场记和部分后期；摄影兼录音（用领夹麦，别用机顶麦）；
美术制片兼演员副导演。不要追求完美声画，故事清楚大于一切。

请填写：
导演：____________（电话 ____________）
摄影：____________
录音：____________
美术/制片：____________
演员：____________
场地：____________（已确认 ____ 月 ____ 日）
器材：____________（相机 / 镜头 / 灯 / 麦 谁负责借）

签名：______  ______  ______  ______  ______`;

/** 交片前终极检查清单 */
const FINAL_CHECK = `【交片前检查清单】（导出成片前逐条打勾）

□ 前 30 秒有钩子
□ 全片只有 1 个主角 + 最多 2 个配角
□ 场景不超过 3 个
□ 对白能再删三分之一
□ 空镜不超过 8 个
□ 结尾没有强行升华
□ 静音看一遍还能看懂故事
□ 字幕无错别字（名字、时间码、镜头号都查）
□ 声音不爆、对白听得清
□ 至少有 3 段完全没有音乐的戏
□ 时长卡在比赛要求范围内（不要超时）
□ 文件命名按比赛要求（学校-团队-片名）
□ 留了 3 份备份，卡没格式化到素材备份完成之后

最后一条铁律：交片前 24 小时不要改片。
你觉得"再改改会更好"的东西，九成是在破坏已经成立的东西。`;

/**
 * 拼出可直接交出去的拍摄包：剧本 + 分工表 + 检查清单。
 * @param {{title:string, type:string, episodes:{title:string, content:string}[]}} script
 * @param {string} [only] 只导出某一集的正文
 */
export function buildShootingPack(script, only) {
  const head = [
    `《${script.title || '未命名'}》`,
    `形式：${script.type || '短片'}`,
    `导出于：${new Date().toLocaleString('zh-CN', { hour12: false })}`,
    '生成工具：剧作间（本地剧本工作台）',
    '',
    '='.repeat(46),
    ''
  ].join('\n');

  // 三份交作业文书（梗概/人物小传/创作阐述）：定稿后在「三份文书」面板生成，导出时排在正文前
  let docBlock = '';
  if (!only) {
    const docs = script.docs || {};
    const parts = [];
    if (docs.synopsis) parts.push('【故事梗概】\n\n' + docs.synopsis);
    if (docs.bios) parts.push('【人物小传】\n\n' + docs.bios);
    if (docs.statement) parts.push('【创作阐述】\n\n' + docs.statement);
    if (parts.length) docBlock = parts.join('\n\n' + '-'.repeat(30) + '\n\n') + '\n\n' + '='.repeat(46) + '\n\n';
  }

  let body;
  if (only) {
    body = `${only.title || '本场'}\n\n${only.content || ''}`;
  } else {
    body = (script.episodes || [])
      .map((ep, i) => `${ep.title || '第' + (i + 1) + '场'}\n\n${ep.content || ''}`)
      .join('\n\n' + '-'.repeat(30) + '\n\n');
  }

  return [head, docBlock, body, '', '='.repeat(46), '', CREW_TABLE, '', '='.repeat(46), '', FINAL_CHECK, ''].join('\n');
}
