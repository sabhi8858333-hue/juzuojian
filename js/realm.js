/**
 * 境界与经验引擎 —— 成长体系 P0（策划案 v1）。
 *
 * 设计纪律（合规红线，违反任何一条本模块就失去意义）：
 *   1. 经验值 = 学习投入度，**不是能力评价**；不排名、不与成绩挂钩；
 *   2. 每满 100 经验升 1 星，星级满 3 才可申请突破；**突破需教师确认**，不由 AI 判定；
 *   3. 经验只涨不扣——失败不扣分、不掉级（让失败感觉安全）；
 *   4. 每日有上限，防刷分；超出当日额度不再计分。
 *
 * 与 js/growth.js 的分工：growth.js 是创作线的过程档案面板（已随功能下线）；
 * 本模块是成长台的境界/经验层，两者不互相依赖。
 * 数据只存本机浏览器（localStorage）。
 */

const KEY = 'growth-realm-v1';

/** 七境界。每境界 3 星；unlock = 该境界解锁的具体能力（升级要解锁能力，不是只涨数字）。 */
export const REALMS = [
  { id: 'R1', name: '学徒·看', unlock: '拉片笔记', need: '完成入门测评', alias: '炼气·感气' },
  { id: 'R2', name: '学徒·记', unlock: '场记表 / 成长档案', need: '连续 3 天完成每日一课', alias: '炼气·凝气' },
  { id: 'R3', name: '助理·拆', unlock: '分镜表', need: '提交 1 份分镜作业', alias: '筑基' },
  { id: 'R4', name: '独立·拍', unlock: '片场模拟 · 自由执导', need: '结构检查全绿', alias: '结丹' },
  { id: 'R5', name: '骨干·带', unlock: '团队任务 / 班级协作', need: '完成 1 次团队作业', alias: '元婴' },
  { id: 'R6', name: '导演·定', unlock: '闽台题材创作包', need: '完成 1 部完整短片', alias: '化神' },
  { id: 'R7', name: '大师·传', unlock: '带新学徒资格', need: '带 3 名学徒完成入门', alias: '渡劫·传道' }
];

/** 经验规则：动作 → 单次经验 / 每日上限。 */
export const XP_RULES = {
  material: { xp: 10, cap: 40, label: '精读资料' },
  video: { xp: 15, cap: 45, label: '看课程视频' },
  case: { xp: 20, cap: 40, label: '案例精读' },
  quiz: { xp: 5, cap: 30, label: '快测答对' },
  drill: { xp: 30, cap: 30, label: '每日一练' },
  stage: { xp: 40, cap: 80, label: '片场闯关' },
  homework: { xp: 50, cap: 50, label: '提交作业' }
};

/** 表演流派境界（与导演/编导同构：七阶×3星，每阶解锁一个具体能力 + 属性）。 */
export const REALMS_ACTING = [
  { id: 'A1', name: '学徒·观', unlock: '观片笔记', need: '完成入门测评', attrs: ['观察力'] },
  { id: 'A2', name: '学徒·摹', unlock: '台词与身段模仿', need: '连续 3 天完成每日一课', attrs: ['模仿力', '台词'] },
  { id: 'A3', name: '助演·配', unlock: '配戏记录', need: '提交 1 份配戏练习', attrs: ['台词', '配合'] },
  { id: 'A4', name: '独角·立', unlock: '独白片段', need: '结构检查全绿', attrs: ['情绪记忆', '镜头感'] },
  { id: 'A5', name: '骨干·带', unlock: '带戏协作', need: '完成 1 次团队作业', attrs: ['带戏', '节奏'] },
  { id: 'A6', name: '主演·定', unlock: '人物小传与定调', need: '完成 1 部完整短片', attrs: ['人物塑造'] },
  { id: 'A7', name: '大师·传', unlock: '带新学徒资格', need: '带 3 名学徒完成入门', attrs: ['传艺'] }
];

/** 戏曲流派境界（唱念做打·手眼身法步）。 */
export const REALMS_OPERA = [
  { id: 'O1', name: '学徒·听', unlock: '听腔笔记', need: '完成入门测评', attrs: ['听辨'] },
  { id: 'O2', name: '学徒·摹', unlock: '身段模仿', need: '连续 3 天完成每日一课', attrs: ['四功五法'] },
  { id: 'O3', name: '助演·配', unlock: '配戏记录', need: '提交 1 份配戏练习', attrs: ['程式', '配合'] },
  { id: 'O4', name: '独立·折', unlock: '一折戏', need: '结构检查全绿', attrs: ['行当', '唱念'] },
  { id: 'O5', name: '骨干·带', unlock: '带班协作', need: '完成 1 次团队作业', attrs: ['做打', '带班'] },
  { id: 'O6', name: '主演·定', unlock: '行当专工', need: '完成 1 部完整短片', attrs: ['剧种', '流派'] },
  { id: 'O7', name: '大师·传', unlock: '带新学徒资格', need: '带 3 名学徒完成入门', attrs: ['传承'] }
];

/** 流派 → 境界体系。编导（导演方向）沿用原七阶。 */
export const REALMS_BY_TRACK = { directing: REALMS, acting: REALMS_ACTING, opera: REALMS_OPERA };

/** 当前流派（v2 分流档案优先；未测时默认编导）。 */
export function trackOf() {
  try {
    const p = JSON.parse(localStorage.getItem('profile-v1') || 'null');
    if (p && p.v === 2 && REALMS_BY_TRACK[p.track]) return p.track; // v2 主流派是用户的最新选择
    const t = JSON.parse(localStorage.getItem('talent-v1') || 'null');
    return t && REALMS_BY_TRACK[t.track] ? t.track : 'directing';
  } catch { return 'directing'; }
}

export function realmsOf(track = trackOf()) {
  return REALMS_BY_TRACK[track] || REALMS;
}

export const DAILY_TOTAL_CAP = 300;

/** 星级显示刻度（网文分阶传统：初期 / 中期 / 圆满）。纯显示，不改数据。 */
export const STAR_LABEL = ['初期', '中期', '圆满'];

/**
 * 入门一次性定级（幂等）。
 * 只在**完全没有学习进度**时写入；已有进度一律不覆盖——老用户的数据不会被入门流程改掉。
 * 上限由调用方保证（genre.initRealmOf 最高给到第 2 境界 0 星）。
 */
export function initLevel(realmIndex = 0, star = 0) {
  const s = load();
  const touched = s.realm > 0 || s.star > 0 || s.xp > 0 || (s.log && s.log.length) || s.init;
  if (touched) return { ok: false, reason: '已有学习进度，未覆盖', state: s };
  s.realm = Math.max(0, Math.min(1, Math.floor(realmIndex) || 0)); // 硬上限：第 2 境界
  s.star = Math.max(0, Math.min(STARS_PER_REALM - 1, Math.floor(star) || 0));
  s.xp = 0;
  s.init = { realm: s.realm, star: s.star, at: Date.now() };
  save(s);
  return { ok: true, state: s };
}
export const STARS_PER_REALM = 3;
export const XP_PER_STAR = 100;

function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function blank() {
  return { realm: 0, star: 0, xp: 0, date: today(), today: {}, todayTotal: 0, pending: null, log: [], init: null };
}

export function load() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (!v || typeof v !== 'object') return blank();
    const s = { ...blank(), ...v };
    if (s.date !== today()) { s.date = today(); s.today = {}; s.todayTotal = 0; } // 跨天清零当日额度
    return s;
  } catch { return blank(); }
}

export function save(s) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* 存不下靠导出兜底 */ }
}

/**
 * 记一次学习行为。返回 { gained, capped, state }。
 * 满 100 自动升星；星级满 3 后经验封顶，等申请突破。
 */
export function award(action) {
  const rule = XP_RULES[action];
  const s = load();
  if (!rule) return { gained: 0, capped: true, state: s };
  const usedAction = s.today[action] || 0;
  const roomAction = Math.max(0, rule.cap - usedAction);
  const roomTotal = Math.max(0, DAILY_TOTAL_CAP - s.todayTotal);
  const gained = Math.max(0, Math.min(rule.xp, roomAction, roomTotal));
  if (gained > 0) {
    s.today[action] = usedAction + gained;
    s.todayTotal += gained;
    s.xp += gained;
    s.log.unshift({ date: s.date, action, xp: gained });
    if (s.log.length > 200) s.log.length = 200;
    while (s.xp >= XP_PER_STAR && s.star < STARS_PER_REALM) {
      s.xp -= XP_PER_STAR;
      s.star += 1;
    }
    if (s.star >= STARS_PER_REALM && s.xp > XP_PER_STAR - 1) s.xp = XP_PER_STAR - 1; // 满星封顶
    save(s);
  }
  return { gained, capped: gained === 0, state: s };
}

/** 当前进度视图（给界面用）。 */
export function progress() {
  const s = load();
  const list = realmsOf();
  const r = list[s.realm] || list[0];
  const next = list[s.realm + 1] || null;
  return {
    realmIndex: s.realm,
    track: trackOf(),
    realmName: r.name,
    unlock: r.unlock,
    need: r.need,
    attrs: r.attrs || [],
    nextName: next ? next.name : null,
    nextNeed: next ? next.need : null,
    star: s.star,
    stars: STARS_PER_REALM,
    starLabel: STAR_LABEL[s.star] || '',
    alias: r.alias || '',
    xp: s.xp,
    xpPerStar: XP_PER_STAR,
    canApply: s.star >= STARS_PER_REALM && !s.pending && !!next,
    pending: s.pending,
    todayTotal: s.todayTotal,
    dailyCap: DAILY_TOTAL_CAP
  };
}

/** 申请突破：星级满 3 后由学生提交作品说明，状态为**待教师确认**（不由 AI 判定）。 */
export function applyPromote(note = '') {
  const s = load();
  const list = realmsOf();
  const next = list[s.realm + 1];
  if (!next || s.star < STARS_PER_REALM || s.pending) return { ok: false, state: s };
  s.pending = { from: list[s.realm].name, to: next.name, note: String(note || '').slice(0, 300), at: Date.now() };
  save(s);
  return { ok: true, state: s };
}

/** 教师确认突破（确认入口在作业中心侧接入；本模块只提供接口）。 */
export function confirmPromote() {
  const s = load();
  if (!s.pending) return { ok: false, state: s };
  s.realm += 1;
  s.star = 0;
  s.xp = 0;
  s.pending = null;
  save(s);
  return { ok: true, state: s };
}

/** 教师驳回突破申请（2026-12-22 v2，作业中心教师端用）：只清待审状态，不动境界/星级/经验。 */
export function rejectPromote() {
  const s = load();
  if (!s.pending) return { ok: false, state: s };
  s.pending = null;
  save(s);
  return { ok: true, state: s };
}
