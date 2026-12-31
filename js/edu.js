/**
 * 教学平台核心：角色、课程、阶段、任务、提交、学习留痕。
 *
 * 为什么单独一个模块：
 *   剧作间原本是个人创作工具——一个人写剧本。要变成教学平台，
 *   核心不是加功能，是回答三个问题：谁在用、数据归谁、谁能看什么。
 *
 * 三条硬约束：
 *   1. AI 使用明细与过程证据链，**只有教师角色能查**。
 *      学生端只看得到「我自己填的声明」。检测结论给学生看，学生就会针对性规避。
 *   2. 权限判断在渲染层做，不是 UI 隐藏。教师接口与学生接口分离。
 *   3. 学习行为留痕在后台跑，不阻塞任何主流程。
 *
 * 依据：
 *   - 教育部《影视编导专业教学标准（高等职业教育专科）》2025 修订（560204）
 *   - 北京电影学院导演系：剧作、表演、视听语言、剪辑四门基础课对应四项核心能力
 *   - 福建艺术职业学院戏剧影视表演专业课程分阶命名法
 *   - 超星学习通：教师端统计/预警/批改，学生端章节学习/任务/学习记录
 *
 * 存储：IndexedDB 的 meta 表（key 前缀 edu:），不改数据库版本号。
 */
import { all as dbAll, get as dbGet, put as dbPut, del as dbDel } from './db.js';
import { contribution } from './ai-ledger.js';

/** 最近一次读到的课程缓存——buildAlerts 拿 roster 用 */
let coursesCache = [];
import { STAGE_GATE } from './growth.js';

const PREFIX = 'edu:';
const ROLE_KEY = 'edu:role';

/* ───────────────────────── 角色 ───────────────────────── */

export const ROLES = {
  teacher: { label: '教师', can: ['create_course', 'publish_task', 'grade', 'view_all', 'view_ai_detail', 'view_trace'] },
  student: { label: '学生', can: ['learn', 'submit', 'view_own', 'fill_declaration'] }
};

/**
 * 角色存储：localStorage 优先，内存兜底。
 *
 * 为什么要有内存兜底：隐私模式、被禁用存储、或某些内嵌环境里 localStorage 不可用。
 * 那时如果直接回落到默认的「教师」，学生端就形同虚设——权限隔离等于没有。
 * 宁可存在内存里（刷新丢失），也不能让角色判断失效。
 */
let _roleMem = null;

function readRole() {
  try {
    const v = localStorage.getItem(ROLE_KEY);
    if (v === 'student' || v === 'teacher') return v;
  } catch { /* 存储不可用，走内存 */ }
  return _roleMem;
}

/** 当前角色。默认教师——本机主使用者是开发者本人，且教师权限是超集。 */
export function role() {
  const v = readRole();
  return v === 'student' ? 'student' : 'teacher';
}

export function setRole(r) {
  const v = r === 'student' ? 'student' : 'teacher';
  _roleMem = v;
  try {
    localStorage.setItem(ROLE_KEY, v);
  } catch { /* 存不了就靠内存，刷新后回默认 */ }
  return v;
}

export function isTeacher() { return role() === 'teacher'; }

/**
 * 权限闸门：没权限就抛错，而不是静默返回空。
 * 静默返回空会让「权限失效」看起来像「没有数据」，这是安全事故的温床。
 */
export function requirePerm(perm) {
  const r = role();
  if (!ROLES[r].can.includes(perm)) {
    throw new Error(`当前角色「${ROLES[r].label}」无权执行：${perm}`);
  }
}

/* ───────────────────────── 阶段定义 ───────────────────────── */

/**
 * 四阶段能力递进。
 * 依据北电作业链「3—30 分钟作业多轮，难度与规模逐步加深加长」
 * 与高职标准「实践性教学 ≥50%」。
 */
export const STAGES = [
  {
    id: 'S1',
    name: '认知与元素',
    goal: '建立影像思维，能读懂戏、写得出大纲',
    pass: '完成 1 份拉片报告 + 1 个完整剧本大纲',
    abilities: ['剧本解读', '素材研读']
  },
  {
    id: 'S2',
    name: '单项技能',
    goal: '能把文字转成分镜，台词与程式动作过关',
    pass: '完成 1—3 分钟片段分镜（含景别、机位、运动、剪辑点）',
    abilities: ['分镜设计', '镜头语言', '台词', '程式动作']
  },
  {
    id: 'S3',
    name: '组合技能',
    goal: '能写导演构思，能指导演员排练',
    pass: '完成 5—10 分钟短片前期全案 + 排练记录',
    abilities: ['场面调度', '演员指导']
  },
  {
    id: 'S4',
    name: '综合创作',
    goal: '能独立执导并解释自己的节奏依据',
    pass: '完成 10—15 分钟作品 + 创作阐述',
    abilities: ['剪辑节奏', '综合创作']
  }
];

export function stageById(id) {
  return STAGES.find(s => s.id === id) || null;
}

/* ───────────────────────── 通用读写 ───────────────────────── */

async function readAll(sub) {
  try {
    const rows = await dbAll('meta');
    return rows
      .filter(r => r && r.value && String(r.id || '').startsWith(PREFIX + sub + ':'))
      .map(r => r.value);
  } catch {
    return [];
  }
}

async function readOne(sub, id) {
  try {
    const rec = await dbGet('meta', `${PREFIX}${sub}:${id}`);
    return rec && rec.value ? rec.value : null;
  } catch {
    return null;
  }
}

async function writeOne(sub, id, value) {
  try {
    await dbPut('meta', { id: `${PREFIX}${sub}:${id}`, value });
    return value;
  } catch {
    return null;
  }
}

async function removeOne(sub, id) {
  try {
    await dbDel('meta', `${PREFIX}${sub}:${id}`);
    return true;
  } catch {
    return false;
  }
}

function uid(p) {
  return p + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

/* ───────────────────────── 课程 ───────────────────────── */

/**
 * 课程结构：
 * { id, title, major(专业), grade(年级), teacher, desc, createdAt }
 */
export async function createCourse(patch = {}) {
  requirePerm('create_course');
  const c = {
    id: uid('course'),
    title: patch.title || '未命名课程',
    major: patch.major || '影视编导',
    grade: patch.grade || '',
    teacher: patch.teacher || '',
    desc: patch.desc || '',
    // 班级名册：逗号/换行分隔的学生名单。有名单才能算「谁没交」——
    // 没名单时只能以「提交过至少一次的人」当班级，没交的永远看不见。
    roster: Array.isArray(patch.roster)
      ? patch.roster.map(x => String(x).trim()).filter(Boolean)
      : String(patch.roster || '').split(/[,，\n]/).map(x => x.trim()).filter(Boolean),
    createdAt: Date.now()
  };
  return writeOne('course', c.id, c);
}

export async function listCourses() {
  const list = (await readAll('course')).sort((a, b) => b.createdAt - a.createdAt);
  coursesCache = list;
  return list;
}

export async function deleteCourse(id) {
  requirePerm('create_course');
  // 连带删掉课程下的任务与提交，避免留下孤儿数据
  const tasks = await listTasks(id);
  for (const t of tasks) {
    const subs = await listSubmissions(t.id);
    for (const s of subs) await removeOne('sub', s.id);
    await removeOne('task', t.id);
  }
  return removeOne('course', id);
}

/* ───────────────────────── 任务 ───────────────────────── */

/**
 * 任务结构：
 * { id, courseId, stageId, title, kind(写作/分镜/表演/编导/做题),
 *   req, minWords, due, needTrace, needDeclare, needPledge,
 *   quiz(做题型才有), createdAt }
 *
 * kind 决定学生端用什么界面：
 *   写作 → 剧本编辑器      分镜 → 分镜工坊
 *   表演 → 台词/程式训练   编导 → 导演构思
 *   做题 → 选择题（留痕重点）
 */
export async function publishTask(patch = {}) {
  requirePerm('publish_task');
  const t = {
    id: uid('task'),
    courseId: patch.courseId || '',
    stageId: patch.stageId || 'S1',
    title: patch.title || '未命名任务',
    kind: patch.kind || '写作',
    ability: patch.ability || '',
    req: patch.req || '',
    minWords: Math.max(0, Number(patch.minWords) || 0),
    due: patch.due || '',
    needTrace: patch.needTrace !== false,
    needDeclare: patch.needDeclare !== false,
    needPledge: patch.needPledge !== false,
    theme: patch.theme || '',
    quiz: Array.isArray(patch.quiz) ? patch.quiz : [],
    createdAt: Date.now()
  };
  return writeOne('task', t.id, t);
}

export async function listTasks(courseId = '') {
  const all = await readAll('task');
  return all
    .filter(t => !courseId || t.courseId === courseId)
    .sort((a, b) => a.createdAt - b.createdAt);
}

export async function getTask(id) {
  return readOne('task', id);
}

export async function deleteTask(id) {
  requirePerm('publish_task');
  const subs = await listSubmissions(id);
  for (const s of subs) await removeOne('sub', s.id);
  return removeOne('task', id);
}

/* ───────────────────────── 提交 ───────────────────────── */

/**
 * 提交结构：
 * { id, taskId, student, content, words,
 *   evidence(过程证据链), aiLedger(AI 台账), declared, pledged,
 *   quizAnswers(做题型), quizScore,
 *   submittedAt, grade: null | { score, comment, returned, gradedAt } }
 *
 * 注意：evidence 与 aiLedger 完整数据**只有教师能查**，
 * 学生端只拿自己的 declared/pledged 与分数。
 */
export async function submit(taskId, patch = {}) {
  requirePerm('submit');
  const task = await getTask(taskId);
  if (!task) throw new Error('任务不存在');

  // 客观题判分在数据层做，不依赖 UI——否则绕过界面提交就拿不到分数。
  // UI 层可以先算好传进来，没传就在这里算。
  const quiz = Array.isArray(task.quiz) ? task.quiz : [];
  const quizAnswers = patch.quizAnswers || {};
  let quizScore = patch.quizScore;
  if (quizScore === undefined || quizScore === null) {
    quizScore = quiz.length ? gradeQuiz(quiz, quizAnswers).score : null;
  }

  const s = {
    id: uid('sub'),
    taskId,
    student: patch.student || '无名',
    content: patch.content || '',
    words: Number(patch.words) || 0,
    evidence: patch.evidence || null,
    aiLedger: patch.aiLedger || [],
    declared: !!patch.declared,
    pledged: !!patch.pledged,
    quizAnswers,
    quizScore,
    submittedAt: Date.now(),
    grade: null
  };
  return writeOne('sub', s.id, s);
}

export async function listSubmissions(taskId = '') {
  const all = await readAll('sub');
  return all
    .filter(s => !taskId || s.taskId === taskId)
    .sort((a, b) => b.submittedAt - a.submittedAt);
}

/**
 * 批改。只有教师能做。
 * returned=true 表示退回重做——学生能看到评语，但看不到检测结论。
 */
export async function grade(subId, { score, comment, returned }) {
  requirePerm('grade');
  const s = await readOne('sub', subId);
  if (!s) throw new Error('提交不存在');
  s.grade = {
    score: returned ? null : (Number(score) || 0),
    comment: comment || '',
    returned: !!returned,
    gradedAt: Date.now()
  };
  return writeOne('sub', s.id, s);
}

/**
 * 学生端看到的提交：**剥掉检测数据**。
 * 这是权限隔离的落地点——不是 UI 隐藏，是数据本身不返回。
 */
export function stripForStudent(s) {
  if (!s) return null;
  return {
    id: s.id,
    taskId: s.taskId,
    student: s.student,
    content: s.content,
    words: s.words,
    declared: s.declared,
    pledged: s.pledged,
    quizAnswers: s.quizAnswers,
    quizScore: s.quizScore,
    submittedAt: s.submittedAt,
    grade: s.grade ? { score: s.grade.score, comment: s.grade.comment, returned: s.grade.returned } : null
  };
}

/** 教师端看到的提交：完整数据，含证据链与 AI 台账 */
export async function getSubmissionForTeacher(id) {
  requirePerm('view_ai_detail');
  return readOne('sub', id);
}

/* ───────────────────────── 学习行为留痕 ───────────────────────── */

const LOG_MAX = 600;

/**
 * 记一条学习行为。**后台执行，不阻塞**。
 * 记什么：访问了哪个页面、停留多久、做了什么动作。
 * 这些数据只有教师能查——学生看不到自己的行为日志（避免表演式学习）。
 */
export function log(action, detail = {}) {
  try {
    const row = {
      id: uid('log'),
      at: Date.now(),
      action,
      ...detail
    };
    dbPut('meta', { id: `${PREFIX}log:${row.id}`, value: row }).catch(() => {});
    return row;
  } catch {
    return null;
  }
}

export async function listLogs(student = '') {
  requirePerm('view_all');
  const all = await readAll('log');
  return all
    .filter(l => !student || l.student === student)
    .sort((a, b) => b.at - a.at)
    .slice(0, LOG_MAX);
}

/** 页面停留：进入时记一次，返回时算时长 */
let _stay = null;
export function enterPage(page, student = '') {
  _stay = { page, student, at: Date.now() };
}
export function leavePage() {
  if (!_stay) return;
  const ms = Date.now() - _stay.at;
  // 停留不足 2 秒的不记——那是误点，不是学习
  if (ms > 2000) log('stay', { page: _stay.page, student: _stay.student, ms });
  _stay = null;
}

/* ───────────────────────── 做题 ───────────────────────── */

/**
 * 选择题判分。客观题自动批，这是学习通的基本能力。
 * 返回 { score, detail }，detail 逐题记录对错——这是「做题留痕」。
 */
export function gradeQuiz(quiz, answers) {
  if (!Array.isArray(quiz) || !quiz.length) return { score: null, detail: [] };
  let right = 0;
  const detail = quiz.map((q, i) => {
    const picked = answers && answers[i];
    const ok = picked === q.answer;
    if (ok) right++;
    return { i, picked: picked ?? null, answer: q.answer, ok };
  });
  return { score: Math.round(right / quiz.length * 100), detail };
}

/* ───────────────────────── 统计（教师端） ───────────────────────── */

/**
 * 学情汇总。只有教师能调。
 * 返回每个学生的：任务数、提交数、已批数、平均分、过程证据等级。
 */
export async function classReport(courseId = '') {
  requirePerm('view_all');
  const courses = await listCourses();
  if (!coursesCache.length) coursesCache = courses;
  const tasks = await listTasks(courseId);
  const taskIds = new Set(tasks.map(t => t.id));
  const subs = (await listSubmissions()).filter(s => taskIds.has(s.taskId));

  const byStudent = {};
  for (const s of subs) {
    const st = byStudent[s.student] || (byStudent[s.student] = {
      student: s.student,
      submitted: 0,
      graded: 0,
      scoreSum: 0,
      traceOk: 0,
      traceWarn: 0,
      declared: 0
    });
    st.submitted++;
    if (s.grade && s.grade.score !== null && !s.grade.returned) { st.graded++; st.scoreSum += s.grade.score; }
    const lv = s.evidence && s.evidence.level;
    if (lv === 'ok') st.traceOk++;
    else if (lv) st.traceWarn++;
    if (s.declared) st.declared++;
  }

  const rows = Object.values(byStudent).map(st => ({
    student: st.student,
    tasks: tasks.length,
    submitted: st.submitted,
    completion: tasks.length ? Math.round(st.submitted / tasks.length * 100) : 0,
    graded: st.graded,
    avgScore: st.graded ? Math.round(st.scoreSum / st.graded) : null,
    traceOk: st.traceOk,
    traceWarn: st.traceWarn,
    declared: st.declared
  }));

  return {
    tasks: tasks.length,
    submissions: subs.length,
    students: rows.length,
    rows: rows.sort((a, b) => b.submitted - a.submitted),
    alerts: buildAlerts(tasks, subs, byStudent, courseId)
  };
}

/**
 * 学情预警：只给事实，不下结论。
 *
 * 依据北京联合大学 2026 年的做法——「AI 是教师的镜子，不是管理者的尺子」：
 * AI 负责大规模扫描与客观记录，研判和干预是教师的事。所以预警文本里
 * 不出现「作弊/可疑/异常」等定性词，只描述可核对的事实（谁没交、证据有哪些、
 * AI 写入占比多少）。每条预警教师都能点开核对原始数据。
 */
function buildAlerts(tasks, subs, byStudent, courseId) {
  const alerts = [];

  // ① 未交：有班级名册时才知道谁没交
  const courses = coursesCache || [];
  const course = courses.find(c => c.id === (courseId || (courses[0] || {}).id));
  const roster = course && course.roster && course.roster.length ? course.roster : null;
  if (roster && tasks.length) {
    const submittedNames = new Set(subs.map(s => s.student));
    const missing = roster.filter(n => !submittedNames.has(n));
    if (missing.length) {
      alerts.push({
        kind: 'MISSING_SUB',
        level: 'attention',
        text: `${missing.length} 人还没有提交过任何任务：${missing.join('、')}`
      });
    }
  }

  // ② 过程记录提示：复用过程链的中性 flags（BURST/ONE_SHOT/SHORT_SPAN/NO_TRACE）
  // 这些文案本来就是「建议问一句」的口径，不是判定
  for (const s of subs) {
    const flags = s.evidence && Array.isArray(s.evidence.flags) ? s.evidence.flags : [];
    if (flags.length) {
      alerts.push({
        kind: 'EVIDENCE_NOTE',
        level: 'attention',
        student: s.student,
        taskId: s.taskId,
        taskTitle: (tasks.find(t => t.id === s.taskId) || {}).title || '',
        text: `${s.student}（${(tasks.find(t => t.id === s.taskId) || {}).title || ''}）：${flags.map(f => f.text).join('；')}`
      });
    }
  }

  // ③ AI 直接写入占比超过该阶段阈值——给的是数字和标准，不是评价
  for (const s of subs) {
    const task = tasks.find(t => t.id === s.taskId);
    if (!task || !task.stageId) continue;
    const gate = STAGE_GATE[task.stageId];
    if (!gate) continue;
    const chars = Number(s.words) || 0;
    const entries = Array.isArray(s.aiLedger) ? s.aiLedger : [];
    if (!entries.length || chars <= 0) continue;
    const r = contribution(chars, entries);
    if (r.aiPct > gate.maxAiPct) {
      alerts.push({
        kind: 'AI_OVER',
        level: 'info',
        student: s.student,
        taskId: s.taskId,
        taskTitle: task.title || '',
        text: `${s.student}（${task.title || ''}）：AI 直接写入占 ${r.aiPct}%，${task.stageId} 阶段标准是不超过 ${gate.maxAiPct}%`
      });
    }
  }

  return alerts;
}

/** 清空全部教学数据（仅教师） */
export async function clearAll() {
  requirePerm('create_course');
  try {
    const rows = await dbAll('meta');
    for (const r of rows) {
      if (r && String(r.id || '').startsWith(PREFIX)) await dbDel('meta', r.id);
    }
    return true;
  } catch {
    return false;
  }
}
