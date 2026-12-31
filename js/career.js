/**
 * 转职系统 —— 能力达标解锁职业（策划案 P1）。
 *
 * 达标判定用**可核验证据**，不用主观打分：
 *   - 境界（realm.js）：学到哪一阶（投入）
 *   - 能力测评分维（placement.js）：是否达到 B（判断；已测则须达标，未测不拦老用户）
 *   - 各能力的练习记录数（成长台档案 growth-desk-v1，按课文能力归类）（过程）
 *   - 作品：由教师确认登记（出口，AI 不判定；不阻断旧有解锁，进「建议单」）
 *
 * 三档建议（careerStatus().advice）：ready 可申请 / pending 补证后申请 / later 暂不建议。
 * 可双修：最多同时 2 个职业；主职业决定成长契约的主攻维，副职业共享证据。
 */
import { load as loadRealm, realmsOf } from './realm.js';
import { lessonById } from './lessons.js';
import { loadHistory, gradeOf } from './placement.js';
import { dimsOfCareer, abilityNameOf } from './ability-map.js';

const KEY = 'career-v1';
const REC_KEY = 'growth-desk-v1';
const PF_KEY = 'career:portfolio-v1';

/** 九职业 + 表演/戏曲。realm = 最低境界序号（0 起）；abilities = 需达标的能力；minEach = 每个能力的最少练习记录数。 */
export const CAREERS = [
  { id: 'director', name: '导演', realm: 3, abilities: ['剧本解读', '视听语言', '分镜设计', '场面调度', '剪辑节奏'], minEach: 2, desc: '定调与取舍，对全部环节负责' },
  { id: 'writer', name: '编剧', realm: 2, abilities: ['剧本解读'], minEach: 3, desc: '故事、结构与台词' },
  { id: 'camera', name: '摄影', realm: 2, abilities: ['视听语言', '分镜设计'], minEach: 2, desc: '画面与机位' },
  { id: 'light', name: '灯光', realm: 2, abilities: ['视听语言'], minEach: 2, desc: '光的方向与层次' },
  { id: 'props', name: '美术道具', realm: 1, abilities: ['视听语言'], minEach: 1, desc: '空间、器物与线索' },
  { id: 'sound', name: '录音', realm: 1, abilities: ['剪辑节奏', '视听语言'], minEach: 1, desc: '声音设计与现场收音' },
  { id: 'edit', name: '剪辑', realm: 2, abilities: ['剪辑节奏'], minEach: 3, desc: '节奏与结构重排' },
  { id: 'color', name: '调色', realm: 2, abilities: ['视听语言', '剪辑节奏'], minEach: 2, desc: '影调与色彩叙事' },
  { id: 'producer', name: '制片', realm: 2, abilities: ['场面调度'], minEach: 2, desc: '资源、档期与协作' },
  // 表演流派
  { id: 'actor', name: '演员', track: 'acting', realm: 2, abilities: ['剧本解读', '视听语言'], minEach: 2, desc: '舞台与镜头前的表演' },
  { id: 'screen_actor', name: '镜头前表演', track: 'acting', realm: 3, abilities: ['视听语言', '场面调度'], minEach: 2, desc: '镜头前的表演、走位与情绪控制' },
  // 戏曲流派
  { id: 'opera_actor', name: '戏曲演员', track: 'opera', realm: 2, abilities: ['剧本解读', '场面调度'], minEach: 2, desc: '行当专工与程式表演' },
  { id: 'opera_drum', name: '司鼓', track: 'opera', realm: 3, abilities: ['视听语言', '剪辑节奏'], minEach: 1, desc: '锣鼓经与全场节奏的统领' }
];

/** 行业岗位参照（页面说明用，纯展示；来源见方案第十节）。 */
export const INDUSTRY_NOTES = [
  { id: 'director', fact: 'ScreenSkills：导演常由戏剧、编剧、副导演、摄影部门转入；入行先做 runner，并自建短片作品集。', src: 'ScreenSkills · Director' },
  { id: 'edit', fact: 'Prospects：剪辑师阶梯 runner → assistant editor（约 3–4 年）→ qualified editor → senior editor，靠 showreel 证明。', src: 'Prospects · Film/video editor' },
  { id: 'writer', fact: '中国网络视听协会 2025：微短剧编剧岗位需求占比 10%，仅次于剪辑；兼具表导演认知的复合型编剧缺口显著。', src: '《2025 微短剧行业生态洞察报告》' },
  { id: 'producer', fact: 'ScreenSkills：制片管理可从 runner 起步，也可由副导演或其它行业项目管理转入。', src: 'ScreenSkills · Production manager' },
  { id: 'actor', fact: '微短剧演员入行路径被压缩：从投简历到开机最快 7 天，拍摄 5–15 天。', src: '《2025 微短剧行业生态洞察报告》' },
  { id: 'camera', fact: '教育部 560204 岗位面向含视听节目创作；影视编导核心课含视听语言、视频剪辑编导。', src: '教育部《职业教育专业教学标准-2025 修订》' }
];

export function industryNoteOf(id) {
  return INDUSTRY_NOTES.find(n => n.id === id) || null;
}

function recs() {
  try {
    const v = JSON.parse(localStorage.getItem(REC_KEY) || '[]');
    return Array.isArray(v) ? v : [];
  } catch { return []; }
}

/** 各能力已练习次数（按课文能力归类）。 */
export function abilityCounts() {
  const map = {};
  recs().forEach(r => {
    const l = lessonById(r.lessonId);
    if (l && l.ability) map[l.ability] = (map[l.ability] || 0) + 1;
  });
  return map;
}

/* ───────────────────────── 作品证据（教师确认登记） ───────────────────────── */

function allPortfolio() {
  try {
    const v = JSON.parse(localStorage.getItem(PF_KEY) || '{}');
    return v && typeof v === 'object' ? v : {};
  } catch { return {}; }
}

export function portfolioOf(careerId) {
  const all = allPortfolio();
  return all[careerId] || null;
}

/** 教师确认登记作品（如 1 份完整片/剧本/表演片段）。 */
export function confirmPortfolio(careerId, note = '') {
  if (!CAREERS.some(c => c.id === careerId)) return { ok: false, reason: '未知职业' };
  const all = allPortfolio();
  all[careerId] = { ok: true, at: Date.now(), note: String(note || '').slice(0, 120) };
  try { localStorage.setItem(PF_KEY, JSON.stringify(all)); } catch { /* 忽略 */ }
  return { ok: true, portfolio: all[careerId] };
}

export function revokePortfolio(careerId) {
  const all = allPortfolio();
  delete all[careerId];
  try { localStorage.setItem(PF_KEY, JSON.stringify(all)); } catch { /* 忽略 */ }
  return { ok: true };
}

/* ───────────────────────── 证据与建议 ───────────────────────── */

function careerTrack(c) {
  return c.track === 'acting' ? 'acting' : c.track === 'opera' ? 'opera' : 'director';
}

/** 该轨最近一次能力测评（同轨才可比）。 */
function latestAssessment(trackId) {
  const h = loadHistory();
  return h.find(x => x.trackId === trackId) || null;
}

/**
 * 每个职业的证据卡与三档建议。
 * 兼容：境界与练习记录仍是硬门槛（老用户不被倒扣）；测评「已测则须 ≥B」，未测不拦并提示去测；
 * 作品为教师确认的登记项，进建议单但不阻断 pickCareer（教师尚未登记时不误伤旧用户）。
 */
export function careerStatus() {
  const s = loadRealm();
  const counts = abilityCounts();
  const realms = realmsOf();
  return CAREERS.map(c => {
    const missing = [];

    // ① 境界（投入）
    const realmOk = s.realm >= c.realm;
    if (!realmOk) missing.push(`境界需到「${realms[c.realm].name}」（当前 ${realms[s.realm].name}）`);

    // ② 练习记录（过程）
    const practiceItems = c.abilities.map(a => ({
      ability: a,
      count: counts[a] || 0,
      need: c.minEach,
      ok: (counts[a] || 0) >= c.minEach
    }));
    practiceItems.forEach(it => {
      if (!it.ok) missing.push(`「${it.ability}」练习记录 ${it.count}/${it.need}`);
    });
    const practiceOk = practiceItems.every(it => it.ok);

    // ③ 测评（判断）——同轨最近一次；未测不拦，测了必须 ≥B
    const trackId = careerTrack(c);
    const hist = latestAssessment(trackId);
    const needDims = dimsOfCareer(c);
    let assessment = { state: 'untested', ok: false, dims: [], trackId };
    if (hist) {
      const rows = needDims.map(d => {
        const got = (hist.dims || []).find(x => x.dim === d);
        const score = got ? got.score : 0;
        const g = gradeOf(score);
        return { dim: d, name: abilityNameOf(d), score, grade: g ? g.id : 'D', ok: score >= 5 };
      });
      const low = rows.filter(r => !r.ok);
      assessment = { state: low.length ? 'low' : 'ok', ok: !low.length, dims: rows, trackId, at: hist.at };
      low.forEach(r => missing.push(`「${r.name}」测评 ${r.grade}（目标 B）`));
    }

    // ④ 作品（出口，教师确认）
    const pf = portfolioOf(c.id);
    const portfolio = { ok: !!pf, at: pf ? pf.at : null, note: pf ? (pf.note || '') : '' };

    const unlocked = realmOk && practiceOk && assessment.state !== 'low';

    // 三档建议
    let advice = 'ready';
    if (!realmOk) advice = 'later';
    else if (unlocked && portfolio.ok) advice = 'ready';
    else if (unlocked && !portfolio.ok) advice = 'pending';
    else if (assessment.state === 'low') advice = 'pending';
    else advice = practiceItems.filter(it => !it.ok).length <= 1 ? 'pending' : 'later';
    const adviceLabel = { ready: '可申请', pending: '补证后申请', later: '暂不建议' }[advice];

    return {
      ...c,
      unlocked,
      missing,
      advice,
      adviceLabel,
      evidence: {
        realm: { ok: realmOk, now: s.realm, need: c.realm, name: realms[c.realm].name },
        assessment,
        practice: { ok: practiceOk, items: practiceItems },
        portfolio
      }
    };
  });
}

export function currentCareers() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || '[]');
    return Array.isArray(v) ? v.filter(id => CAREERS.some(c => c.id === id)) : [];
  } catch { return []; }
}

/** 选择职业（最多 2 个，须已解锁）。返回 { ok, reason, list }。 */
export function pickCareer(id) {
  const st = careerStatus().find(c => c.id === id);
  if (!st) return { ok: false, reason: '未知职业', list: currentCareers() };
  if (!st.unlocked) return { ok: false, reason: st.missing.join('；') || '尚未达标', list: currentCareers() };
  const list = currentCareers();
  if (list.includes(id)) return { ok: true, reason: '已选择', list };
  if (list.length >= 2) return { ok: false, reason: '最多双修两个职业，先卸下一个', list };
  list.push(id);
  try { localStorage.setItem(KEY, JSON.stringify(list)); } catch { /* 存不下忽略 */ }
  return { ok: true, reason: '已就职', list };
}

export function dropCareer(id) {
  const list = currentCareers().filter(x => x !== id);
  try { localStorage.setItem(KEY, JSON.stringify(list)); } catch { /* 忽略 */ }
  return list;
}

/** 职业建议单（可导出、教师可复核）：目标职业、四维证据、三档建议、缺口。 */
export function adviceMarkdown(dateStr = '') {
  const st = careerStatus();
  const picked = currentCareers();
  const target = picked.length ? st.filter(c => picked.includes(c.id)) : st.filter(c => c.advice !== 'later');
  const lines = [
    '# 职业建议单',
    '',
    `- 生成：${dateStr || new Date().toISOString().slice(0, 10)}`,
    '- 依据：能力测评（规则判分）+ 成长台练习记录 + 教师确认登记；AI 不参与判定',
    '- 口径：三档建议为「可申请 / 补证后申请 / 暂不建议」，不排名、不是能力定级',
    ''
  ];
  target.forEach(c => {
    const ev = c.evidence;
    lines.push(`## ${c.name}｜${c.adviceLabel}${c.unlocked ? '（已达标）' : ''}`);
    lines.push(`- 境界：${ev.realm.ok ? '✓' : '✗'} 需「${ev.realm.name}」`);
    lines.push(`- 测评：${ev.assessment.state === 'untested' ? '未测（建议去能力测评做一次）'
      : ev.assessment.dims.map(d => `${d.name} ${d.grade}${d.ok ? '' : '（未达 B）'}`).join('、')}`);
    lines.push(`- 练习：${ev.practice.items.map(i => `${i.ability} ${i.count}/${i.need}`).join('、')}`);
    lines.push(`- 作品：${ev.portfolio.ok ? '已由教师确认' : '待教师确认（交 1 份完整片/剧本/表演片段）'}`);
    if (c.missing.length) lines.push(`- 缺口：${c.missing.join('；')}`);
    lines.push('');
  });
  lines.push('教师复核栏：__________');
  lines.push('');
  lines.push('说明：本单由规则计算生成；重大影响评价须教师确认，异议走人工复核。');
  return lines.join('\n');
}
