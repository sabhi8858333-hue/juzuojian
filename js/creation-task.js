/**
 * 创作实践任务：教师布置 → 学生创作 → 提交 → 教师看过程并批改。
 *
 * 为什么单独做一个轻量模块，而不是挂在旧作业中心上：
 *   老师要的是「编导专业实践闭环」——选题、写大纲、AI 润色、拆镜头、
 *   拍摄清单、提交、看修改痕迹。旧作业中心的字段是通用作业，装不下这些。
 *
 * 纪律：
 *   - 不自动评分、不排名。分数和评语由教师填。
 *   - 原创占比 / AI 占比只是事实统计，不做原创性判定。
 *   - 数据只在本机 localStorage，无账号、无服务器。
 */
import { hashWork } from './export-package.js';

const TASK_KEY = 'studio:creation:tasks';
const SUB_KEY = 'studio:creation:subs';

function read(key, fallback) {
  try {
    const v = JSON.parse(localStorage.getItem(key) || 'null');
    return v && typeof v === 'object' ? v : fallback;
  } catch { return fallback; }
}
function write(key, val) {
  try { localStorage.setItem(key, JSON.stringify(val)); return true; } catch { return false; }
}
function uid(prefix) {
  return prefix + ':' + Date.now().toString(36) + ':' + Math.random().toString(36).slice(2, 8);
}

/* ---------------- 教师任务 ---------------- */

export function listTasks() {
  const db = read(TASK_KEY, { tasks: [] });
  return Array.isArray(db.tasks) ? db.tasks : [];
}

export function createTask(patch = {}) {
  const task = {
    id: uid('task'),
    title: String(patch.title || '未命名创作任务').trim(),
    brief: String(patch.brief || '').trim(),
    topicId: patch.topicId || '',
    topicName: String(patch.topicName || '').trim(),
    minChars: Math.max(0, Number(patch.minChars) || 0),
    needTrace: patch.needTrace !== false,
    needDeclare: patch.needDeclare !== false,
    dueAt: String(patch.dueAt || ''),
    createdAt: Date.now()
  };
  const db = read(TASK_KEY, { tasks: [] });
  db.tasks = Array.isArray(db.tasks) ? db.tasks : [];
  db.tasks.unshift(task);
  write(TASK_KEY, db);
  return task;
}

export function deleteTask(id) {
  const db = read(TASK_KEY, { tasks: [] });
  db.tasks = (db.tasks || []).filter(t => t.id !== id);
  write(TASK_KEY, db);
  const subs = read(SUB_KEY, { subs: [] });
  subs.subs = (subs.subs || []).filter(s => s.taskId !== id);
  write(SUB_KEY, subs);
}

/* ---------------- 学生提交 ---------------- */

export function listSubs(taskId = '') {
  const db = read(SUB_KEY, { subs: [] });
  const rows = Array.isArray(db.subs) ? db.subs : [];
  return (taskId ? rows.filter(s => s.taskId === taskId) : rows)
    .slice().sort((a, b) => b.at - a.at);
}

export function submitWork(payload = {}) {
  const row = {
    id: uid('sub'),
    taskId: payload.taskId || '',
    scriptId: payload.scriptId || '',
    title: String(payload.title || '未命名作品').trim(),
    author: String(payload.author || '').trim(),
    className: String(payload.className || '').trim(),
    topicName: String(payload.topicName || '').trim(),
    topic: payload.topic || null,
    logline: String(payload.logline || '').trim(),
    outlineRaw: String(payload.outlineRaw || ''),
    taskTitle: String(payload.taskTitle || '').trim(),
    chars: Number(payload.chars) || 0,
    text: String(payload.text || ''),
    versions: Array.isArray(payload.versions) ? payload.versions : [],
    shots: Array.isArray(payload.shots) ? payload.shots : [],
    shootList: payload.shootList || { places: [], props: [], roles: [], gears: [] },
    evidence: payload.evidence || null,
    ledger: payload.ledger || null,
    declaration: String(payload.declaration || ''),
    at: Date.now(),
    score: null,
    comment: '',
    returned: false
  };
  const db = read(SUB_KEY, { subs: [] });
  db.subs = Array.isArray(db.subs) ? db.subs : [];
  // 同一任务 + 同一剧本重复提交：保留最新一份，旧版本不丢，换个 id 归档
  const dup = db.subs.findIndex(s => s.taskId === row.taskId && s.scriptId === row.scriptId && !s.returned);
  if (dup >= 0) db.subs[dup].returned = true;
  db.subs.unshift(row);
  write(SUB_KEY, db);
  return row;
}

export function gradeWork(id, patch = {}) {
  const db = read(SUB_KEY, { subs: [] });
  const row = (db.subs || []).find(s => s.id === id);
  if (!row) return null;
  if (patch.score !== undefined) {
    const n = Number(patch.score);
    row.score = Number.isFinite(n) && n >= 0 ? n : null;
  }
  if (patch.comment !== undefined) row.comment = String(patch.comment || '');
  if (patch.returned !== undefined) row.returned = !!patch.returned;
  row.gradedAt = Date.now();
  write(SUB_KEY, db);
  return row;
}

export function removeSub(id) {
  const db = read(SUB_KEY, { subs: [] });
  db.subs = (db.subs || []).filter(s => s.id !== id);
  write(SUB_KEY, db);
}

/* ---------------- 教师批注（按版本定位） ---------------- */

/**
 * 老师对某一版写批注。批注只存在提交记录里，不改动学生正文一字。
 * 学生端看不到批注保存动作，但导出审阅包时批注会一并带上。
 */
export function annotateVersion(subId, versionIndex, text) {
  const db = read(SUB_KEY, { subs: [] });
  const row = (db.subs || []).find(s => s.id === subId);
  if (!row) return null;
  const i = Number(versionIndex);
  if (!Number.isInteger(i) || i < 0) return null;
  row.annotations = row.annotations && typeof row.annotations === 'object' ? row.annotations : {};
  const t = String(text || '').trim();
  if (t) row.annotations[i] = t;
  else delete row.annotations[i];
  row.annotatedAt = Date.now();
  write(SUB_KEY, db);
  return row;
}

/* ---------------- 跨设备：提交包 / 审阅包 导入导出 ----------------
 *
 * 为什么用文件而不是账号：这是单机浏览器应用，没有登录与云数据库。
 * 离线批改的通行做法（Moodle / Blackboard / 超星等）是「下载提交 → 本地批改 → 回传反馈」。
 * 这里做成同一思路：学生导出提交包给老师；老师批量导入、批改；再导出审阅包发回给学生导入。
 * 不引入账号、不依赖外网；文件里带 kind 与 schemaVersion，导入时校验并去重。
 */

const PACKAGE_SCHEMA = 1;
const MAX_TEXT = 200000;

function normSub(raw, fallbackScript) {
  if (!raw || typeof raw !== 'object') return null;
  const s = fallbackScript && typeof fallbackScript === 'object' ? fallbackScript : {};
  const w = raw.work && typeof raw.work === 'object' ? raw.work : raw;
  if (!w || typeof w !== 'object') return null;
  if (!w.title && !w.text && w.score == null && !w.comment && !w.annotations) return null;
  const scoreNum = w.score == null || w.score === '' ? null : Number(w.score);
  return {
    id: String(w.id || uid('sub')),
    taskId: String(w.taskId || ''),
    scriptId: String(w.scriptId || ''),
    title: String(w.title || '未命名作品').trim().slice(0, 120),
    author: String(w.author || '').trim().slice(0, 40),
    className: String(w.className || '').trim().slice(0, 60),
    topicName: String(w.topicName || (w.topic && w.topic.name) || '').trim().slice(0, 80),
    topic: w.topic || null,
    logline: String(w.logline || s.logline || '').trim().slice(0, 500),
    outlineRaw: String(w.outlineRaw || s.outlineRaw || '').slice(0, 50000),
    taskTitle: String(w.taskTitle || '').trim().slice(0, 120),
    chars: Number(w.chars) || 0,
    text: String(w.text || '').slice(0, MAX_TEXT),
    versions: Array.isArray(w.versions) ? w.versions.slice(-20) : [],
    shots: Array.isArray(w.shots) ? w.shots.slice(0, 60) : [],
    shootList: w.shootList && typeof w.shootList === 'object' ? w.shootList : { places: [], props: [], roles: [], gears: [] },
    evidence: w.evidence || null,
    ledger: w.ledger || null,
    declaration: String(w.declaration || '').slice(0, 5000),
    at: Number(w.at) || Date.now(),
    score: Number.isFinite(scoreNum) && scoreNum >= 0 ? scoreNum : null,
    comment: String(w.comment || '').slice(0, 2000),
    returned: !!w.returned,
    annotations: w.annotations && typeof w.annotations === 'object' ? w.annotations : {},
    gradedAt: w.gradedAt || null,
    annotatedAt: w.annotatedAt || null,
    importedAt: Date.now()
  };
}

function itemsOfPackage(payload) {
  if (Array.isArray(payload)) return payload;
  if (!payload || typeof payload !== 'object') return [];
  if (Array.isArray(payload.works)) return payload.works;
  if (payload.work) return [payload.work];
  // 也接受老师单份审阅包（直接是提交对象）
  if (payload.id && (payload.title || payload.text)) return [payload];
  return [];
}

/**
 * 教师端导入学生提交包：接受单个 _创作包.json / {kind:'juzuo-submission',work} / works 数组。
 * 同一 id 重复导入不新增：保留教师已有批注/评分，只更新学生快照。
 */
export function importSubmissions(payload) {
  const rawItems = itemsOfPackage(payload);
  const fallback = payload && payload.script && typeof payload.script === 'object' ? payload.script : null;
  const db = read(SUB_KEY, { subs: [] });
  db.subs = Array.isArray(db.subs) ? db.subs : [];
  let adds = 0, updates = 0, skipped = 0;
  rawItems.slice(0, 200).forEach(raw => {
    const inc = normSub(raw, fallback);
    if (!inc) { skipped++; return; }
    // 旧包没有校验值就跳过；有校验值只做传递完整性提示，不据此拒绝整份提交
    const pkgHash = (payload && !Array.isArray(payload) && !Array.isArray(payload.works) && payload.integrity)
      || (raw && raw.integrity) || '';
    if (pkgHash) {
      inc.integrity = String(pkgHash);
      inc.integrityOk = hashWork(inc) === pkgHash;
    }
    const idx = db.subs.findIndex(s => s.id === inc.id);
    if (idx < 0) {
      db.subs.unshift(inc);
      adds++;
    } else {
      const old = db.subs[idx] || {};
      db.subs[idx] = {
        ...inc,
        annotations: old.annotations && Object.keys(old.annotations).length ? old.annotations : inc.annotations,
        score: old.score == null ? inc.score : old.score,
        comment: old.comment || inc.comment,
        returned: old.returned !== undefined ? old.returned : inc.returned,
        gradedAt: old.gradedAt || inc.gradedAt,
        annotatedAt: old.annotatedAt || inc.annotatedAt,
        importedAt: Date.now()
      };
      updates++;
    }
  });
  db.subs = db.subs.slice(0, 500);
  write(SUB_KEY, db);
  return { ok: true, adds, updates, skipped, total: db.subs.length };
}

/**
 * 学生端导入老师审阅包：只合并批注/评分/评语/退回状态，不动自己的正文与版本。
 * 单份审阅包若本地没有对应提交，会补一份“审阅回执副本”；班级成批文件只更新已有提交。
 */
export function importReviewPackage(payload) {
  const isBatch = Array.isArray(payload) || (payload && Array.isArray(payload.works));
  const rawItems = itemsOfPackage(payload);
  const db = read(SUB_KEY, { subs: [] });
  db.subs = Array.isArray(db.subs) ? db.subs : [];
  let adds = 0, updates = 0, skipped = 0;
  rawItems.slice(0, 200).forEach(raw => {
    const inc = normSub(raw, null);
    if (!inc) { skipped++; return; }
    const idx = db.subs.findIndex(s => s.id === inc.id);
    if (idx < 0) {
      if (isBatch) { skipped++; return; }
      db.subs.unshift({ ...inc, importedAt: Date.now() });
      adds++;
    } else {
      const row = db.subs[idx];
      if (inc.annotations && Object.keys(inc.annotations).length) row.annotations = { ...(row.annotations || {}), ...inc.annotations };
      if (inc.score != null) row.score = inc.score;
      if (inc.comment) row.comment = inc.comment;
      if (inc.returned !== undefined) row.returned = inc.returned;
      if (inc.gradedAt) row.gradedAt = inc.gradedAt;
      if (inc.annotatedAt) row.annotatedAt = inc.annotatedAt;
      row.reviewImportedAt = Date.now();
      updates++;
    }
  });
  write(SUB_KEY, db);
  return { ok: true, adds, updates, skipped, total: db.subs.length };
}
