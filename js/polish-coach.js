/**
 * 润色教练：弱点诊断 → 1 分钟小练习 → 验收（2026-12-18，N5/N6 纯逻辑）
 *
 * 纪律：诊断引用学生自己的句子；练习在独立区域，绝不产出可粘进正文的改后句；
 * 验收只说"过了/还差一点"，不打分。拒绝理由进台账，不进正文。
 * 借鉴 KissMySkills / pgoell `/coach` 的"诊断 2–3 个弱点、掌握才换"方法，
 * 规则为本产品自设，不冒充官方要求。
 */

export const COACH_BAR = '教练模式：只指出你句子里的具体问题，不替你改。交作业前自己决定采纳哪条。';

function takeQuote(line, n = 26) {
  const s = String(line || '').replace(/\s+/g, ' ').trim();
  return s.length > n ? s.slice(0, n) + '…' : s;
}

/**
 * 从学生原文找最多 3 个具体弱点。每条都引用原文；不写改后句。
 * 纯本地规则：断网可用，也不假装读懂语义。
 */
export function diagnoseWeaknesses(text) {
  const src = String(text || '');
  const lines = src.split(/\r?\n/).map(x => x.trim()).filter(Boolean);
  if (!src.trim()) return [];
  const out = [];

  const filler = lines.find(l => /(?:很|非常|特别|真的|十分)/.test(l));
  if (filler) out.push({
    id: 'filler', label: '程度词代替了具体描写', quote: takeQuote(filler),
    exercise: '在这句里找一个「很／非常」：不用程度词，写一个看得见的动作或物件。把你写的动作发给我验。',
    check: /很|非常|特别|真的|十分/
  });

  const tell = lines.find(l => /(伤心|难过|高兴|生气|害怕|愤怒|开心|紧张|焦虑)/.test(l));
  if (tell) out.push({
    id: 'tell', label: '情绪词直接说出来了', quote: takeQuote(tell),
    exercise: '把这句里的情绪词去掉，只留人物身体的一个动作。发给我看看能不能看出情绪。',
    check: /伤心|难过|高兴|生气|害怕|愤怒|开心|紧张|焦虑/
  });

  const long = lines.slice().sort((a, b) => b.length - a.length)[0];
  if (long && long.length >= 45) out.push({
    id: 'long', label: '一句话做了两件以上的事', quote: takeQuote(long, 34),
    exercise: '把这句按「谁做了什么」拆成两句，每句只做一件事。把你拆的两句发给我验。',
    check: null
  });

  const hasDialogue = lines.some(l => /^\S{1,8}\s*[：:]/.test(l));
  if (!hasDialogue && lines.length >= 4 && out.length < 3) out.push({
    id: 'dialogue', label: '整场没有一句台词', quote: takeQuote(lines[Math.floor(lines.length / 2)]),
    exercise: '给这一场加一句角色不肯让步的话（只写一句）。发给我看。',
    check: null
  });

  return out.slice(0, 3);
}

/**
 * 验收小练习。只回 pass / next，不写改后句、不打分。
 * check 为正则时：原文里的毛病还在练习里 → 还差一点（允许学生解释，故不阻断）。
 */
export function verifyExercise(w, practice) {
  const s = String(practice || '').trim();
  if (s.length < 6) return { pass: false, message: '再写具体一点，至少一句话。' };
  if (w && w.check && w.check.test(s)) {
    return { pass: false, message: '还差一点：这里还能看到原来的写法。再试一次，或者写下你为什么保留它。' };
  }
  if (w && w.id === 'long' && s.split(/[。！？!?]/).filter(Boolean).length < 2) {
    return { pass: false, message: '还差一点：要拆成两句，每句只做一件事。' };
  }
  return { pass: true, message: '这项过了。换下一个弱点，或者回到正文继续写。' };
}

/** N6：拒绝态。理由进台账、进证据包；正文一律不碰。 */
export function rejectBlock(b, reason) {
  return {
    ...b,
    status: 'rejected',
    reason: String(reason || '').trim().slice(0, 300),
    revised: ''   // 拒绝对 AI 建议一律不写入正文
  };
}

export function isAdopted(b) {
  return !!b && b.status === 'adopted';
}

/** 定稿只取采纳块；拒绝/未采纳/失败块保留原文。 */
export function mergedText(blocks) {
  return (blocks || []).map(b => (isAdopted(b) ? (b.revised || b.original || '') : (b.original || ''))).join('\n\n');
}

/** 导出用：拒绝理由清单，供过程材料包引用。 */
export function rejectionMarkdown(blocks) {
  const rows = (blocks || []).filter(b => b.status === 'rejected' && b.reason);
  if (!rows.length) return '';
  const L = ['## 我拒绝的建议', ''];
  rows.forEach((b, i) => L.push(`${i + 1}. 「${takeQuote(b.original, 40)}」——${b.reason}`));
  L.push('');
  return L.join('\n');
}
