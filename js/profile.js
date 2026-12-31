/**
 * 用户档案 —— 入门流程的落点（2026-12-22）。
 *
 * 档案 = 入门快照（流派 / 测评结果 / 初始等级 / 天赋）+ 指向既有模块的引用。
 * v2（分流培养）：同一存储键 profile-v1 内部升级 v:2——主流派（track）+ 本土能力流派
 * （ability）+ 档位（tier）+ 天赋本土型（talentV2）；v1 字段保留，读取兼容。
 * 纪律：
 *   - 不改动任何既有存储键（talent-v1 / growth-realm-v1 / career-v1 /
 *     growth-desk-v1 / placement:* / stage-drops-v1 全部原样保留）；
 *   - 初始等级通过 realm.initLevel() 一次性写入，**幂等**：已有学习进度则不覆盖；
 *   - 入门定位不是能力评价：档案里如实写明「规则判分、不排名、非 AI 评分」。
 */
import { genreById, initRealmOf, saveRun, loadRuns, compareRuns } from './genre.js';
import { initLevel, progress } from './realm.js';
import { loadPlan } from './talent.js';

const KEY = 'profile-v1';
const GENRE_KEY = 'genre-v1';

function ls(key) {
  try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; }
}
function lsSet(key, val) {
  try { localStorage.setItem(key, JSON.stringify(val)); } catch { /* 存不下靠导出兜底 */ }
}

export function hasProfile() {
  const p = ls(KEY);
  return !!(p && p.genre);
}

export function loadProfile() {
  const p = ls(KEY);
  // v2 分流档案没有 genre 字段——只要档案本身有效就返回，由调用方按版本分流
  return p && (p.genre || (p.v === 2 && p.ability)) ? p : null;
}

export function currentGenreId() {
  const p = loadProfile();
  if (p) return p.genre;
  const g = ls(GENRE_KEY);
  return g && g.id ? g.id : null;
}

/** 老用户判断：已有专业流派方案 / 境界进度 / 成长记录任一存在。 */
export function hasLegacyData() {
  try {
    if (loadPlan()) return true;
    const r = ls('growth-realm-v1');
    if (r && (r.realm > 0 || r.star > 0 || r.xp > 0 || (r.log && r.log.length))) return true;
    const recs = ls('growth-desk-v1');
    if (Array.isArray(recs) && recs.length) return true;
  } catch { /* 读不到就当没有 */ }
  return false;
}

/**
 * 建档。graded 来自 genre.gradeGenre()；talent 来自 talent.talentFrom()。
 * 返回 { ok, profile, level }。
 */
export function createProfile({ genreId, graded, talent, track = 'directing', direction = null }) {
  const genre = genreById(genreId);
  if (!genre) return { ok: false, reason: '未知流派' };
  const lv = graded ? initRealmOf(graded) : { realm: 0, star: 0 };
  const level = initLevel(lv.realm, lv.star); // 幂等：已有进度不覆盖
  if (graded) saveRun(graded); // 入门测也进历史，供复测做增值对比
  const now = Date.now();
  const profile = {
    v: 1,
    genre: genre.id,
    genreName: genre.name,
    track,
    direction: direction ? { id: direction.id, name: direction.name } : null,
    initTest: graded
      ? {
          score: graded.score, max: graded.max, ratio: Math.round(graded.ratio * 100) / 100,
          gradeName: graded.gradeName,
          dims: [...new Set(graded.detail.map(d => d.dim))],
          wrong: graded.detail.filter(d => !d.ok).map(d => d.id),
          at: graded.at,
          note: '规则判分（固定卷 + 难度权重），非 AI 评分；仅作入门定位，不排名、不作为能力评价。'
        }
      : null,
    talent: talent || null,
    initRealm: { realm: level.state.realm, star: level.state.star, applied: level.ok },
    createdAt: now,
    updatedAt: now
  };
  lsSet(KEY, profile);
  lsSet(GENRE_KEY, { id: genre.id, name: genre.name, at: now });
  return { ok: true, profile, level };
}

/** 老用户一键建档：沿用现有方向与进度，不重测、不改境界。 */
export function adoptExisting(genreId) {
  const genre = genreById(genreId) || genreById('xuanhuan');
  const plan = loadPlan();
  return createProfile({
    genreId: genre.id,
    graded: null,
    talent: plan ? { type: '沿用现有方向', abilities: plan.abilities || [], tendencies: plan.tendencies || [] } : null,
    track: (plan && plan.track) || 'directing'
  });
}

/**
 * 复测：只记录增值，**不改境界**（突破仍需教师确认；复测不刷等级）。
 * 返回与上一次同流派测评的对比。
 */
export function recordRetake(graded) {
  if (!graded) return { ok: false };
  const prev = loadRuns(graded.genreId)[0] || null;
  saveRun(graded);
  const p = loadProfile();
  if (p) lsSet(KEY, { ...p, lastRetakeAt: Date.now(), updatedAt: Date.now() });
  return { ok: true, compare: compareRuns(prev, graded) };
}

/** 换二级方向：不降级、不清经验。 */
export function switchDirection(dirId) {
  const p = loadProfile();
  if (!p) return { ok: false };
  const g = genreById(p.genre);
  const d = ((g && g.directions) || []).find(x => x.id === dirId);
  if (!d) return { ok: false };
  const next = { ...p, direction: { id: d.id, name: d.name }, updatedAt: Date.now() };
  lsSet(KEY, next);
  return { ok: true, profile: next };
}

/** 换流派：不降级、不清经验，只换主线与推荐。 */
export function switchGenre(genreId) {
  const p = loadProfile();
  const genre = genreById(genreId);
  if (!p || !genre) return { ok: false };
  const next = { ...p, genre: genre.id, genreName: genre.name, updatedAt: Date.now() };
  lsSet(KEY, next);
  lsSet(GENRE_KEY, { id: genre.id, name: genre.name, at: Date.now() });
  return { ok: true, profile: next };
}

function fmtDate(ts) {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** 档案导出（Markdown）——学习证据与合规留痕。 */
export function exportProfileMarkdown() {
  const p = loadProfile();
  if (!p) return '# 用户档案\n\n（尚未建档）\n';
  const pr = progress();
  const genre = genreById(p.genre) || {};
  const L = [];
  L.push('# 用户档案 · 剧作间', '');
  L.push(`- 建档时间：${fmtDate(p.createdAt)}`);
  L.push(`- 流派：**${p.genreName}**（${genre.core || ''}）`);
  L.push(`- 平台类目依据：${genre.platform || '—'}`);
  L.push(`- 专业轨道：${p.track === 'opera' ? '戏曲' : p.track === 'acting' ? '表演' : '编导'}`);
  if (p.direction) L.push(`- 二级方向：**${p.direction.name}**`);
  L.push(`- 当前境界：**${pr.realmName}**${pr.alias ? `（${pr.alias}）` : ''} · ${pr.starLabel} · 经验 ${pr.xp}/${pr.xpPerStar}`);
  L.push('');
  L.push('## 一、入门测评', '');
  if (p.initTest) {
    L.push(`- 结果：${p.initTest.gradeName}（得分 ${p.initTest.score}/${p.initTest.max}，正确率 ${Math.round(p.initTest.ratio * 100)}%）`);
    L.push(`- 初始等级：第 ${p.initRealm.realm + 1} 境界 · ${p.initRealm.star} 星${p.initRealm.applied ? '' : '（已有学习进度，未覆盖）'}`);
    if (p.initTest.wrong.length) L.push(`- 需补的题：${p.initTest.wrong.join('、')}`);
    L.push(`- 口径：${p.initTest.note}`);
  } else {
    L.push('- 沿用现有方向建档，未重新测评。');
  }
  const runs = loadRuns(p.genre);
  if (runs.length) {
    L.push(`- 测评历史（近 ${Math.min(runs.length, 5)} 次）：`);
    runs.slice(0, 5).forEach((r, i) => {
      L.push(`  - ${fmtDate(r.at)}｜${r.gradeName}｜${Math.round(r.ratio * 100)}%`);
      if (i === 0 && runs[1]) {
        const c = compareRuns(runs[1], runs[0]);
        if (c) L.push(`  - 与上次相比：${c.delta >= 0 ? '+' : ''}${Math.round(c.delta * 100)} 个百分点（补上 ${c.fixed.length} 题，退回 ${c.lost.length} 题）`);
      }
    });
    L.push('- 口径：复测只记录增值，不改境界；突破仍需教师确认。');
  }
  L.push('');
  L.push('## 二、天赋类型', '');
  if (p.talent) {
    L.push(`- 类型：**${p.talent.typeName || p.talent.type || '—'}**`);
    if (p.talent.desc) L.push(`- 说明：${p.talent.desc}`);
    if (p.talent.abilities && p.talent.abilities.length) L.push(`- 每日一课优先：${p.talent.abilities.join('、')}`);
    L.push('- 口径：天赋只决定学习路径先后，不打分、不评级、不影响经验与突破。');
  } else {
    L.push('（未测）');
  }
  L.push('');
  L.push('## 三、闽台题材映射', '');
  (genre.mintai || []).forEach(m => L.push(`- ${m}`));
  L.push('');
  L.push('## 四、局限声明', '');
  L.push('- 入门测评为固定卷规则判分，不是能力评价，不与成绩挂钩；');
  L.push('- 突破仍需教师确认，不由 AI 判定；');
  L.push('- 数据仅存本机浏览器，导出本档案即为备份。', '');
  return L.join('\n');
}

/* ═══════════════════════ v2 分流档案（2026-12-22） ═══════════════════════ */

/** 是否已有 v2 分流档案。 */
export function hasProfileV2() {
  const p = ls(KEY);
  return !!(p && p.v === 2 && p.ability);
}

/** v1 或 v2 任一档案存在（闸门用）。 */
export function hasAnyProfile() {
  return hasProfile() || hasProfileV2();
}

/** 读 v2 档案（v1 档案返回 null）。 */
export function loadProfileV2() {
  const p = ls(KEY);
  return p && p.v === 2 && p.ability ? p : null;
}

/**
 * 建 v2 分流档案。graded 来自 branching.assessTrack()；talentV2 来自 branching.localizeTalent()。
 * 返回 { ok, profile, level }。老用户沿用（adopted=true）时不写测评、不覆盖等级。
 */
export function createProfileV2({ track, trackName, abilityId, abilityName, direction = null, graded = null, tier = null, talentV2 = null, adopted = false }) {
  const ab = abilityId;
  if (!ab) return { ok: false, reason: '缺少能力流派' };
  const lv = graded && graded.initRealm ? graded.initRealm : { realm: 0, star: 0 };
  const level = initLevel(lv.realm, lv.star); // 幂等：已有进度不覆盖
  const now = Date.now();
  const profile = {
    v: 2,
    track,
    trackName: trackName || track,
    ability: ab,
    abilityName: abilityName || ab,
    direction: direction ? { id: direction.id, name: direction.name } : null,
    tier: tier || (adopted ? 'observe' : 'foundation'),
    tierName: tier === 'open' ? '开门' : tier === 'choose' ? '择路' : tier === 'observe' ? '未定·观察' : '筑基',
    talentV2: talentV2 || null,
    assessment: graded
      ? {
          score: graded.score, max: graded.max, ratio: Math.round(graded.ratio * 100) / 100,
          gradeName: graded.gradeName, tier: graded.tier, tierReason: graded.tierReason,
          at: graded.at,
          note: '固定卷规则判分，非 AI 评分；只作入门定位，不排名、不作为能力评价。'
        }
      : null,
    initRealm: { realm: level.state.realm, star: level.state.star, applied: level.ok },
    adopted: !!adopted,
    createdAt: now,
    updatedAt: now
  };
  lsSet(KEY, profile);
  lsSet(GENRE_KEY, { id: `v2:${ab}`, name: abilityName || ab, at: now }); // 旧键保持有值，向后兼容
  return { ok: true, profile, level };
}

/** 换能力流派：不降级、不清经验，只换路径与推荐。 */
export function switchAbilityV2(abilityId, abilityName) {
  const p = loadProfileV2();
  if (!p) return { ok: false };
  const next = { ...p, ability: abilityId, abilityName: abilityName || abilityId, tier: p.tier, updatedAt: Date.now() };
  lsSet(KEY, next);
  lsSet(GENRE_KEY, { id: `v2:${abilityId}`, name: abilityName || abilityId, at: Date.now() });
  return { ok: true, profile: next };
}

/** 换 v2 二级方向：不降级、不清经验。 */
export function switchDirectionV2(dirId, dirName) {
  const p = loadProfileV2();
  if (!p) return { ok: false };
  const next = { ...p, direction: { id: dirId, name: dirName || dirId }, updatedAt: Date.now() };
  lsSet(KEY, next);
  return { ok: true, profile: next };
}

/** v2 复测：只记录增值（assessment:history 由 branching.saveAssessment 负责），不改档案档位与境界。 */
export function recordRetakeV2() {
  const p = loadProfileV2();
  if (!p) return { ok: false };
  lsSet(KEY, { ...p, lastRetakeAt: Date.now(), updatedAt: Date.now() });
  return { ok: true };
}

/**
 * 教师复核（2026-12-22 v2，作业中心教师端用）：核定档位并留痕。
 * 依据 TC260《人工智能应用安全指引 教育》6.5——分类分班等重大影响评价须人工审核
 * 批准 / 否决 / 调整并说明理由；机器判定不替代教师。
 */
export function teacherReviewV2({ tier, tierName, note = '' }) {
  const p = loadProfileV2();
  if (!p) return { ok: false };
  const next = {
    ...p,
    tier,
    tierName: tierName || p.tierName,
    teacherReview: { tier, tierName: tierName || p.tierName, note: String(note || '').slice(0, 200), at: Date.now() },
    updatedAt: Date.now()
  };
  lsSet(KEY, next);
  return { ok: true, profile: next };
}
