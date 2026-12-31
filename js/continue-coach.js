/**
 * 续写 Think 模式（2026-12-18，N7 纯逻辑）
 *
 * Think 阶段只做两件事：从上一场原文里摘出「还没解决的东西」，问一个问题。
 * 不生成续写文本、不给可粘进正文的句子；Write 阶段沿用 aiLock，AI 无写入路径。
 * 依据：MAIKE《Thinking Is Not Writing》Think/Write 分离（只借设计，不借数字）。
 */

import { ask } from './socratic.js';

const HOOK_WORDS = /吵|拒绝|不肯|抢|夺|摔|骂|走开|不理|删|退|迟到|发现|拿走|藏|骗|瞒|撞见|分手|退学|辞职|搬走|欠|没说|没答|没找到|没还/;
const OBJECT_WORDS = /钥匙|信|照片|手机|录音|账本|戒指|包|伞|药|票|刀|杯子|书|门口|灯/;

/** 取上一场的原文片段，不编造情节。 */
export function lastSceneExcerpt(prevText, max = 220) {
  const s = String(prevText || '').trim();
  if (!s) return '';
  const tail = s.slice(-Math.max(max * 3, 300));
  const head = tail.split(/\r?\n/).findIndex(l => /^场\s*\d+|^\d+[\.、]/.test(l.trim()));
  const body = head >= 0 ? tail.split(/\r?\n/).slice(head).join('\n') : tail;
  return body.length > max ? '…' + body.slice(-max) : body;
}

/**
 * 未解决问题清单：只用原文里出现的字句作证据。
 * @returns {string[]} 问题式描述（不是续写文本）
 */
export function unresolvedIssues(prevText) {
  const src = String(prevText || '');
  if (!src.trim()) return [];
  const lines = src.split(/\r?\n/).map(x => x.trim()).filter(Boolean);
  const out = [];
  const hook = lines.filter(l => HOOK_WORDS.test(l)).slice(-1)[0];
  if (hook) out.push(`上一场有一处没解决：「${hook.length > 46 ? hook.slice(0, 46) + '…' : hook}」。你打算让它在这里继续，还是先放一放？`);
  const obj = lines.filter(l => OBJECT_WORDS.test(l)).slice(-1)[0];
  if (obj) out.push(`上场出现的物件在这里还要不要出现：「${obj.length > 46 ? obj.slice(0, 46) + '…' : obj}」？`);
  const q = lines.filter(l => /[?？]/.test(l)).slice(-1)[0];
  if (q) out.push(`上一场留了一个问题：「${q.length > 46 ? q.slice(0, 46) + '…' : q}」。这一场要不要先回答它？`);
  if (!out.length) {
    out.push('上一场没有检测到明显的钩子。你自己看一眼：人物进场时想做而没做的事是什么？');
  }
  return out.slice(0, 3);
}

/** Think 面板完整内容：清单 + 一个追问（问句来自本地阶梯，断网可用）。 */
export function thinkBrief(prevText, turn = 0, opts = {}) {
  const issues = unresolvedIssues(prevText);
  const q = ask('continue', turn, opts);
  return {
    issues,
    question: q.question,
    level: q.level,
    text: ['【上一场留下了什么没解决】', ...issues.map((x, i) => `${i + 1}. ${x}`), '', `【陪练只问一句 · ${q.level}】`, q.question].join('\n')
  };
}

/** Think 回答后是否允许进 Write：学生必须自己写点东西。 */
export function canEnterWrite(answer) {
  return String(answer || '').trim().length >= 12;
}
