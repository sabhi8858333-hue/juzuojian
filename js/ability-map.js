/**
 * 统一能力词典 —— 三功能融合 P0（2026-12-22）。
 *
 * 一份 id 贯通三处：
 *   能力测评维度（placement.DIMS）↔ 课文 ability（lessons.LESSONS）↔ 职业门槛（career.CAREERS）
 * 目的：测评说「视听语言 C」时，系统知道该推哪篇课文、该计哪条职业证据、该建议补哪个岗位缺口。
 *
 * 纪律：
 *   - 只读映射，不写任何存储键；
 *   - 「场面调度」在测评里没有独立维度，按方案挂靠 structure（不新建维度、不动题库）；
 *   - 表演/戏曲轨的课文本库暂以 5 个通用 ability 标注（剧本解读/视听语言/分镜设计/剪辑节奏/场面调度），
 *     故非编导维度 lessonAbilities 留空——契约会落回今日一课轮换，不硬凑。
 */

export const ABILITIES = [
  // ── 编导/导演轨（教育部 560204 六项能力 + 上大 12 项毕业要求对齐）──
  { dim: 'script', name: '剧本解读', lessonAbilities: ['剧本解读'], careerAbilities: ['剧本解读'],
    source: '教育部影视编导 560204：剧本创作；上大毕业要求 3「电影剧作创作原则」' },
  { dim: 'structure', name: '剧作结构', lessonAbilities: ['剧本解读', '场面调度'], careerAbilities: ['场面调度'],
    source: '上大毕业要求 3；AFI：narrative design and structure' },
  { dim: 'visual', name: '视听语言', lessonAbilities: ['视听语言', '分镜设计'], careerAbilities: ['视听语言', '分镜设计'],
    source: '北电导演系四门基础课之「视听语言」；教育部 560204 视听语言' },
  { dim: 'editing', name: '剪辑节奏', lessonAbilities: ['剪辑节奏'], careerAbilities: ['剪辑节奏'],
    source: '北电四门基础课之「剪辑」；上大毕业要求 6' },
  { dim: 'source', name: '素材研读', lessonAbilities: ['剧本解读'], careerAbilities: [],
    source: '教育部 560204：根据素材创作微电影/短剧' },
  { dim: 'ai', name: 'AI 边界与合规', lessonAbilities: [], careerAbilities: [],
    source: '教育部《教师生成式人工智能应用指引》；TC260 教育指引 6.5' },
  // ── 表演轨（550205）──
  { dim: 'lines', name: '台词', lessonAbilities: [], careerAbilities: [],
    source: '戏剧影视表演 550205 核心课「台词」' },
  { dim: 'method', name: '表演方法', lessonAbilities: [], careerAbilities: [],
    source: '550205 核心课「表演」；斯坦尼规定情境/行动三要素' },
  { dim: 'camera_acting', name: '镜头前表演', lessonAbilities: [], careerAbilities: [],
    source: '550205 核心课「镜头前表演」' },
  { dim: 'repertoire', name: '剧目赏析', lessonAbilities: [], careerAbilities: [],
    source: '550205 核心课「剧目」' },
  // ── 戏曲轨（550203）──
  { dim: 'gongfa', name: '四功五法', lessonAbilities: [], careerAbilities: [],
    source: '戏曲表演 550203：四功（唱念做打）五法（手眼身法步）' },
  { dim: 'genres', name: '剧种知识', lessonAbilities: [], careerAbilities: [],
    source: '550203：戏曲唱腔及身段讲解、示范与辅导' },
  { dim: 'chengshi', name: '程式动作', lessonAbilities: [], careerAbilities: [],
    source: '550203 剧目表演；梨园戏十八步科母' },
  { dim: 'opera_rep', name: '剧目赏析', lessonAbilities: [], careerAbilities: [],
    source: '550203 剧目；折子戏结构训练' }
];

const BY_DIM = Object.fromEntries(ABILITIES.map(a => [a.dim, a]));

/** 维度 id → 词条。 */
export function byDim(dim) {
  return BY_DIM[dim] || null;
}

export function abilityNameOf(dim) {
  return (BY_DIM[dim] || {}).name || dim;
}

/** 某测评维度 → 可练的课文 ability 列表（可能为空）。 */
export function lessonAbilitiesOf(dim) {
  return (BY_DIM[dim] || {}).lessonAbilities || [];
}

/** 课文 ability（中文）→ 测评维度 id；找不到返回 null。 */
export function dimOfLessonAbility(name) {
  const hit = ABILITIES.find(a => (a.lessonAbilities || []).includes(name));
  return hit ? hit.dim : null;
}

/** 职业门槛能力（中文）→ 测评维度 id；找不到返回 null。 */
export function dimOfCareerAbility(name) {
  const hit = ABILITIES.find(a => (a.careerAbilities || []).includes(name));
  return hit ? hit.dim : null;
}

/** 一个职业的必需能力 → 去重后的测评维度列表（用于四维证据与契约主攻）。 */
export function dimsOfCareer(career) {
  if (!career || !Array.isArray(career.abilities)) return [];
  const out = [];
  career.abilities.forEach(a => {
    const d = dimOfCareerAbility(a);
    if (d && !out.includes(d)) out.push(d);
  });
  return out;
}

/** 全部职业能力名都能映射到维度（给测试与体检用）。 */
export function unmappedCareerAbilities(career) {
  if (!career || !Array.isArray(career.abilities)) return [];
  return career.abilities.filter(a => !dimOfCareerAbility(a));
}
