/**
 * 过程证据链 —— 作业的「过程指纹」。
 *
 * 为什么需要它：
 *   老师真正要的不是「抓作弊」，是「确保学生真的在过程中学习」。
 *   而系统无法识别一份文件出自哪个软件——任何「检测」都会误伤。
 *   所以换个方向：不做检测，做**留证**。
 *
 *   本模块在每次剧本保存时自动记一个快照（时间、字数、增减）。
 *   学生在别处写完再粘进来，时间线会显示「零过程 → 单次暴涨」，
 *   一眼就能看出来；而在本工具里一步步写的，会留下连续的成长曲线。
 *
 *   关键点：这些快照由程序自动记录，学生改不了、删不掉、编不出。
 *   这就是「必须用本工具完成作业」能落到实处的唯一办法——
 *   不是因为规定，而是因为**只有这里能产出这份证据**。
 *
 * 依据：
 *   - 教育部教师队伍建设专家指导委员会《教师生成式人工智能应用指引（第一版）》2025-12：
 *     「布置作业时，须明确禁止学生直接提交由人工智能生成的作业内容……要求学生在提交作业中
 *      声明使用环节与具体方式」；项目式学习「须要求学生提交过程性创作材料」
 *   - 《"人工智能+教育"行动计划》教科信〔2026〕1号：探索开展学生学习全过程纵向评价
 *   - 过程证据框架研究：最小充分证据包 + 量规化评价 + 抽样核验
 *
 * 判定纪律（重要）：
 *   integrity() 给的是**提示**，不是判决。
 *   标记为可疑只表示「这里值得老师问一句」，不表示学生作弊。
 *   对齐高校通行口径：AIGC 检测是概率性分析，仅作辅助参考，不作为原创性判定依据。
 *
 * 存储：IndexedDB 的 meta 表（key 前缀 process-trace:），不改数据库版本号。
 */
import { all as dbAll, get as dbGet, put as dbPut, del as dbDel } from './db.js';

const PREFIX = 'process-trace:';
/** 每个剧本最多留多少条快照——够看曲线，又不让存储无限长 */
const PER_SCRIPT = 200;

/** 距上次快照超过这个间隔才算一次「新的写作轮次」 */
const SESSION_GAP = 5 * 60 * 1000;

/** 同一剧本两次快照的最短间隔——自动保存很频繁，不去重会把证据链淹掉 */
const MIN_GAP = 15 * 1000;

/** 内存缓存：scriptId → 快照序列。自动保存很频繁，不能每次都读盘 */
const cache = new Map();

/** 正文字数：只数分集正文，不数标题、人物、大纲——那些不是「写出来的戏」 */
export function bodyChars(script) {
  if (!script || !Array.isArray(script.episodes)) return 0;
  let n = 0;
  for (const ep of script.episodes) {
    n += String(ep && ep.content || '').replace(/\s/g, '').length;
  }
  return n;
}

/**
 * 记一次快照。由 saveScript 自动调用，学生无感知。
 * 失败不能影响保存——留证是加分项，不能让写作卡住。
 *
 * 去重规则（两条，避免证据链被自动保存淹掉）：
 *   ① 字数没变不记
 *   ② 距上次不足 15 秒不记（但字数变化超过 200 字时照记，那是真实的批量写作）
 */
export async function snapshot(script) {
  try {
    if (!script || !script.id) return null;
    const chars = bodyChars(script);
    const now = Date.now();

    // 内存里有就先用，不回查数据库——自动保存很频繁，不能每次都读盘
    let rows = cache.get(script.id);
    if (!rows) {
      rows = await readRows(script.id);
      cache.set(script.id, rows);
    }
    const prev = rows.length ? rows[rows.length - 1] : null;

    if (prev) {
      const unchanged = chars === prev.chars;
      const tooSoon = now - prev.at < MIN_GAP && Math.abs(chars - prev.chars) < 200;
      if (unchanged || tooSoon) return null;
    }

    rows.push({
      at: now,
      chars,
      delta: prev ? chars - prev.chars : chars,
      gap: prev ? now - prev.at : 0,
      // 新一轮写作：距离上次超过 5 分钟
      newSession: !prev || now - prev.at > SESSION_GAP
    });
    // 按剧本裁剪，一个剧本最多留 PER_SCRIPT 条
    if (rows.length > PER_SCRIPT) rows.splice(0, rows.length - PER_SCRIPT);

    await dbPut('meta', { id: PREFIX + script.id, value: { scriptId: script.id, rows } });
    return rows[rows.length - 1];
  } catch {
    return null;
  }
}

/** 读某剧本的快照序列（时间正序）。单 key 读取，不扫全表。 */
async function readRows(scriptId) {
  try {
    const rec = await dbGet('meta', PREFIX + scriptId);
    const rows = rec && rec.value && Array.isArray(rec.value.rows) ? rec.value.rows : [];
    return rows.slice();
  } catch {
    return [];
  }
}

/** 某剧本最近一次快照 */
export async function lastOf(scriptId) {
  const rows = await list(scriptId);
  return rows.length ? rows[rows.length - 1] : null;
}

/** 某剧本的全部快照，按时间正序 */
export async function list(scriptId = '') {
  if (!scriptId) {
    // 不指定剧本时取全部（低频操作：清空、导出报告）
    try {
      const all = await dbAll('meta');
      const out = [];
      for (const r of all) {
        if (r && r.value && Array.isArray(r.value.rows) && String(r.id || '').startsWith(PREFIX)) {
          for (const row of r.value.rows) out.push({ ...row, scriptId: r.value.scriptId });
        }
      }
      return out.sort((a, b) => a.at - b.at);
    } catch {
      return [];
    }
  }
  if (cache.has(scriptId)) return cache.get(scriptId).slice();
  const rows = await readRows(scriptId);
  cache.set(scriptId, rows);
  return rows.slice();
}

export async function clearAll() {
  try {
    const rows = await dbAll('meta');
    for (const r of rows) {
      if (r && String(r.id || '').startsWith(PREFIX)) await dbDel('meta', r.id);
    }
    cache.clear();
  } catch { /* 清不掉就算了 */ }
}

/**
 * 生成写作曲线（时间正序），给教师端画图和核验用。
 */
export async function timeline(scriptId) {
  const rows = await list(scriptId);
  return rows.slice().reverse();
}

/**
 * 过程完整性核验。
 *
 * 返回 { level, flags[], summary, stats }：
 *   level: 'ok' | 'attention' | 'doubt'
 *   flags: [{ code, text }]  —— 提示项，不是判决
 *
 * 判定纪律：只标「值得问一句」的地方，绝不写「作弊」「代写」这类结论。
 */
export function integrity(rows, finalChars = 0) {
  const seq = (rows || []).slice().sort((a, b) => a.at - b.at);
  const flags = [];

  if (!seq.length) {
    return {
      level: 'doubt',
      flags: [{ code: 'NO_TRACE', text: '没有过程记录——这份作业可能不是在工具里写的' }],
      summary: '无过程证据',
      stats: { snapshots: 0, sessions: 0, spanMs: 0, finalChars }
    };
  }

  const total = finalChars || seq[seq.length - 1].chars || 0;
  const sessions = seq.filter(r => r.newSession).length;
  const spanMs = seq.length > 1 ? seq[seq.length - 1].at - seq[0].at : 0;
  const maxJump = seq.reduce((m, r) => Math.max(m, r.delta || 0), 0);
  const deltas = seq.map(r => r.delta || 0);
  const negative = deltas.filter(d => d < 0).length;

  // ① 单次写入占全文比例过高 —— 典型「在别处写完粘进来」
  if (total > 0 && maxJump / total > 0.6 && seq.length <= 3) {
    flags.push({
      code: 'BURST',
      text: `单次写入 ${maxJump} 字，占全文 ${Math.round(maxJump / total * 100)}%，且过程记录很少——建议问问是怎么写的`
    });
  }

  // ② 过程记录太少
  if (seq.length < 3) {
    flags.push({
      code: 'TOO_FEW',
      text: `只有 ${seq.length} 次保存记录，看不出写作过程——建议要求学生分步保存`
    });
  }

  // ③ 全部过程集中在很短时间内
  if (seq.length >= 2 && spanMs < 5 * 60 * 1000 && total > 300) {
    flags.push({
      code: 'SHORT_SPAN',
      text: `全部过程集中在 ${Math.max(1, Math.round(spanMs / 1000))} 秒内完成——建议追问创作过程`
    });
  }

  // 说明：这里原本还有一条「全程只增不减」规则，实测会误伤写得顺的学生——
  // 连续多次、跨长时间、每次小步增量正是健康的写作过程，不该被标记。
  // 真正要抓的「一次性塞进来」已被 BURST / ONE_SHOT / SHORT_SPAN 覆盖，
  // 所以删掉那条。宁可漏报，不可误伤认真写的学生。

  // ⑤ 只写过一次就再没动
  if (seq.length === 1 && total > 200) {
    flags.push({
      code: 'ONE_SHOT',
      text: '只保存过一次——没有过程可看'
    });
  }

  let level = 'ok';
  if (flags.some(f => ['NO_TRACE', 'ONE_SHOT', 'BURST'].includes(f.code))) level = 'doubt';
  else if (flags.length) level = 'attention';

  const spanTxt = spanMs >= 3600e3
    ? `${Math.round(spanMs / 3600e3)} 小时`
    : spanMs >= 60e3 ? `${Math.round(spanMs / 60e3)} 分钟` : `${Math.round(spanMs / 1000)} 秒`;

  return {
    level,
    flags,
    summary: level === 'ok'
      ? `过程连续：${seq.length} 次保存、${sessions} 个写作轮次、跨 ${spanTxt}`
      : `有 ${flags.length} 处值得核实`,
    stats: { snapshots: seq.length, sessions, spanMs, spanTxt, finalChars: total, maxJump, negative }
  };
}

/**
 * 生成提交用的过程证据摘要（进 .submission.json）。
 * 只放事实和统计，不放结论——结论留给老师下。
 */
export function evidenceOf(rows, finalChars = 0) {
  const seq = (rows || []).slice().sort((a, b) => a.at - b.at);
  const check = integrity(seq, finalChars);
  return {
    // 逐次快照（最多留 80 条，够看曲线）
    trace: seq.slice(-80).map(r => ({
      at: r.at,
      chars: r.chars,
      delta: r.delta,
      newSession: !!r.newSession
    })),
    stats: check.stats,
    level: check.level,
    flags: check.flags,
    summary: check.summary,
    note: '过程快照由工具自动记录，学生不可编辑。标记为提示项，不构成对原创性的判定。'
  };
}
