/**
 * 流派与天赋测试 —— 首次进入选流派 + 偏好测试生成个性化方案（策划案 P1）。
 *
 * 纪律：天赋测试测的是**学习偏好与职业倾向**，不是能力评定——
 *   不打分、不评级、不与成绩挂钩（教育部《教师生成式人工智能应用指引》）。
 * 产出：倾向标签 → 每日一课优先能力 / 推荐课程 / 匹配导师 / 推荐闽台素材。
 */
import { RESOURCES } from './course-resources.js';

const KEY = 'talent-v1';

/** 三流派对接教育部《职业教育专业教学标准》专业代码。 */
export const TRACKS = [
  { id: 'opera', name: '戏曲', code: '550203', desc: '唱念做打、程式与剧种' },
  { id: 'acting', name: '表演', code: '550205', desc: '台词、表演方法与镜头前表演' },
  { id: 'directing', name: '编导', code: '560204', desc: '剧本解读、视听语言与分镜调度' }
];

/** 倾向标签 → 优先能力。 */
export const TENDENCY_ABILITY = {
  拆解: ['剧本解读', '视听语言'],
  创作: ['剧本解读', '分镜设计'],
  调度: ['场面调度', '分镜设计'],
  技术: ['剪辑节奏', '视听语言']
};

/** 六道偏好题，每题三个选项，选项带倾向标签（可多标签）。 */
export const QUESTIONS = [
  { q: '拿到一部片子，你最先想做什么？', opts: [{ t: '一帧一帧拆它怎么拍', tags: ['拆解'] }, { t: '想自己写一场类似的戏', tags: ['创作'] }, { t: '想如果我来排机位会怎么排', tags: ['调度'] }] },
  { q: '卡住的时候，你更愿意？', opts: [{ t: '找同类作品对照着看', tags: ['拆解'] }, { t: '换个人物设定重写', tags: ['创作'] }, { t: '先把手上的工具玩熟', tags: ['技术'] }] },
  { q: '小组作业里，你自然的角色是？', opts: [{ t: '把大家的想法写下来', tags: ['创作'] }, { t: '安排谁做什么、什么时候做', tags: ['调度'] }, { t: '把成片剪出来', tags: ['技术'] }] },
  { q: '哪类内容最让你看得进去？', opts: [{ t: '拉片与镜头分析', tags: ['拆解'] }, { t: '剧本与人物', tags: ['创作'] }, { t: '幕后与现场调度', tags: ['调度'] }] },
  { q: '你更想被人记住的是？', opts: [{ t: '这个故事是我写的', tags: ['创作'] }, { t: '这场戏是我排的', tags: ['调度'] }, { t: '这个镜头是我剪的', tags: ['技术'] }] },
  { q: '学新东西时，你偏好？', opts: [{ t: '先看原理再动手', tags: ['拆解'] }, { t: '先动手做再回头看', tags: ['技术'] }, { t: '先跟人讨论', tags: ['调度'] }] }
];

/**
 * 天赋五型（2026-12-22）——按网文「金手指来源分类」设计：
 * 外挂型→规划型、天赋型→直觉型、重生/知识型→考据型、宝物/资源型→素材型、技能/辅助型→拆解型。
 *
 * 纪律：只决定学习路径先后与推荐内容，**不打分、不评级、不影响经验与突破**
 * （好金手指必须有限制——否则天赋就变成了能力评价）。
 */
export const TALENTS = {
  直觉型: {
    proto: '天赋型金手指（先天语感 / 画面感）',
    desc: '先有感觉再找方法：画面、节奏、情绪来得快。',
    abilities: ['剧本解读', '分镜设计'],
    mintai: ['福建土楼', '泉州南音', '霞浦滩涂']
  },
  考据型: {
    proto: '知识型（信息优势）',
    desc: '爱查资料、记设定，细节要有出处才放心。',
    abilities: ['剧本解读', '视听语言'],
    mintai: ['妈祖信俗', '马尾船政', '洛阳桥']
  },
  素材型: {
    proto: '宝物 / 资源型',
    desc: '善积累与拼接，素材库是主场。',
    abilities: ['剪辑节奏', '视听语言'],
    mintai: ['闽南茶桌仔', '福州角梳', '泉州花灯']
  },
  拆解型: {
    proto: '技能 / 辅助型',
    desc: '爱拉片、拆结构，先弄清「为什么这么拍」。',
    abilities: ['剧本解读', '视听语言'],
    mintai: ['莆仙戏', '高甲戏', '三坊七巷']
  },
  规划型: {
    proto: '系统 / 外挂型',
    desc: '按流程推进，节奏稳定，很少掉链子。',
    abilities: ['场面调度', '分镜设计'],
    mintai: ['闽南除夕围炉', '尾牙', '平潭·闽台溯源']
  }
};

/** 倾向标签 → 天赋型。 */
export const TAG_TALENT = { 创作: '直觉型', 考据: '考据型', 技术: '素材型', 拆解: '拆解型', 调度: '规划型' };

/** 入门用题库：现有 6 题 + 1 道考据题（方向页仍用原 6 题，不受影响）。 */
export const TALENT_QUESTIONS = [
  ...QUESTIONS,
  { q: '看到一个陌生题材，你的第一反应是？', opts: [{ t: '先查它是怎么来的、有什么依据', tags: ['考据'] }, { t: '先找几部同类作品对照着看', tags: ['拆解'] }, { t: '先动手试一段看看手感', tags: ['创作'] }] }
];

/** 由答案生成天赋型（不打分）。answers = 每题所选选项下标数组。 */
export function talentFrom(answers = []) {
  const score = {};
  TALENT_QUESTIONS.forEach((q, qi) => {
    const opt = (q.opts || [])[answers[qi]];
    (opt?.tags || []).forEach(tag => { score[tag] = (score[tag] || 0) + 1; });
  });
  const sorted = Object.entries(score).sort((a, b) => b[1] - a[1]);
  const tendencies = sorted.slice(0, 2).map(([k]) => k);
  const type = TAG_TALENT[sorted[0]?.[0]] || '拆解型';
  const def = TALENTS[type];
  return {
    type,
    typeName: type,
    proto: def.proto,
    desc: def.desc,
    tendencies,
    abilities: def.abilities,
    mintai: def.mintai,
    note: '天赋只决定学习路径先后，不打分、不评级、不影响经验与突破。'
  };
}

export function loadPlan() {
  try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; }
}

export function clearPlan() {
  try { localStorage.removeItem(KEY); } catch { /* 忽略 */ }
}

/** 由流派 + 答案生成方案。answers = 每题所选选项下标数组。 */
export function planFrom(trackId, answers = []) {
  const track = TRACKS.find(t => t.id === trackId) || TRACKS[2];
  const score = {};
  answers.forEach((ai, qi) => {
    const opt = (QUESTIONS[qi] || {}).opts?.[ai];
    (opt?.tags || []).forEach(tag => { score[tag] = (score[tag] || 0) + 1; });
  });
  const tendencies = Object.entries(score).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([k]) => k);
  const abilities = [...new Set(tendencies.flatMap(t => TENDENCY_ABILITY[t] || []))];
  const courses = RESOURCES.filter(r => abilities.includes(r.ability)).slice(0, 4)
    .map(r => ({ title: r.title, org: r.org, url: r.url, ability: r.ability, kind: r.kind }));
  const mentors = [
    { name: '校内指导教师', role: '作业批改与突破确认', note: '在作业中心提交作品后由教师确认' },
    ...RESOURCES.filter(r => r.kind === 'UP主').slice(0, 3).map(r => ({ name: r.title, role: 'UP 主导学 · ' + r.ability, note: r.org }))
  ];
  const plan = {
    track: track.id, trackName: track.name, trackCode: track.code,
    tendencies, abilities, courses, mentors,
    mintai: ['歌仔戏', '福建土楼', '三坊七巷', '泉州南音', '闽剧'].slice(0, 3),
    at: Date.now()
  };
  try { localStorage.setItem(KEY, JSON.stringify(plan)); } catch { /* 存不下忽略 */ }
  return plan;
}
