import { UNIT_LABEL } from './store.js';

function unitOf(type) {
  return UNIT_LABEL[type] || '场';
}

/**
 * 本地兜底：没网 / 没配 Key / 调用失败时用。
 * 只做"能做对的事"——格式整理、词句清理、结构骨架；不假装能写出新情节。
 */

const WORD_MAP = [
  [/仿佛/g, '像'],
  [/不禁/g, '忍不住'],
  [/不由自主地/g, '忍不住'],
  [/倏然|倏地/g, '忽然'],
  [/霎时间|霎时/g, '一下子'],
  [/顿时/g, '立刻'],
  [/旋即/g, '马上'],
  [/缓缓/g, '慢慢'],
  [/微微一笑/g, '笑了笑'],
  [/嘴角勾起一抹[^，。！？]*/g, '扯了下嘴角'],
  [/眸子|眼眸/g, '眼睛'],
  [/心中五味杂陈/g, '心里堵得慌'],
  [/空气中弥漫着/g, ''],
  [/值得注意的是/g, ''],
  [/与此同时/g, '这时'],
  [/然而/g, '可'],
  [/因此/g, '所以'],
  [/说道/g, '说'],
  [/开口道/g, '开口'],
  [/十分|非常/g, '很'],
  [/极为/g, '特别'],
  [/沉默了片刻/g, '顿了顿'],
  [/深吸一口气/g, '吸了口气']
];

const LIGHT_MAP = [
  [/仿佛/g, '像'],
  [/不禁/g, '忍不住'],
  [/顿时/g, '立刻'],
  [/十分|非常/g, '很']
];

function tidy(text) {
  return text
    .replace(/[ \t]+$/gm, '')
    .replace(/。{2,}/g, '。')
    .replace(/，{2,}/g, '，')
    .replace(/！{2,}/g, '！')
    .replace(/？{2,}/g, '？')
    .replace(/，。/g, '。')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/^[ \t]+/gm, m => (m.length > 2 ? '  ' : m));
}

function normalizeDialogueColon(text) {
  return text.split('\n').map(line => {
    const m = line.match(/^(\s*)([\u4e00-\u9fa5]{2,5}):(?!\/)(.*)$/);
    if (!m) return line;
    return m[1] + m[2] + '：' + m[3];
  }).join('\n');
}

function splitLongSentences(text, limit) {
  return text.split('\n').map(line => {
    if (line.length <= limit) return line;
    if (/^场\s*\d|^第/.test(line.trim())) return line;
    // 只在台词/动作的长句里动刀：把第 3 个逗号之后的逗号换句号
    let commaCount = 0;
    let out = '';
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '，') {
        commaCount++;
        if (commaCount >= 3 && line.length - i > 8) { out += '。'; commaCount = 0; continue; }
      }
      out += ch;
    }
    return out;
  }).join('\n');
}

/**
 * 本地润色
 * @returns {string} 处理后的文本
 */
export function offlinePolish(text, directions = [], strength = '中') {
  const dirs = directions.length ? directions : ['去AI味'];
  const onlyGrammar = dirs.length === 1 && dirs[0] === '修语病';

  let out = String(text || '');
  out = tidy(out);
  out = normalizeDialogueColon(out);

  if (!onlyGrammar) {
    const map = strength === '轻' ? LIGHT_MAP : WORD_MAP;
    for (const [re, to] of map) out = out.replace(re, to);
    out = tidy(out);
  }

  if (strength === '重' || dirs.includes('更紧凑')) {
    out = splitLongSentences(out, 48);
    out = out.split('\n').map(l => l.replace(/^（?\s*(?:他|她)\s*(?:沉默|愣|怔)[^。\n]*。$/g, '')).join('\n');
    out = tidy(out);
  }

  if (strength === '重') {
    out = out.replace(/\n\n+/g, '\n\n');
  }

  return out.trim();
}

/* ---------------- 结构骨架 ---------------- */

const BEATS = [
  ['不对劲的小事', '主角在日常场景里遇到一件不对劲的小事，他选择先忽略', '那件小事又出现了一次，比上次更明显'],
  ['试着省事', '主角用最省事的办法处理，结果把事情弄得更糟', '他发现这事跟某个具体的人有关'],
  ['正面撞上', '主角和那个人当面对上，谁都不肯让', '对方说了一句他没法反驳的话'],
  ['付出代价', '为了往下查，主角付出了他不想付的东西', '他拿到一条不该知道的线索'],
  ['搞错方向', '主角发现自己一直盯着错的人、错的事', '真正的麻烦这时候才开始'],
  ['最低点', '主角一个人待着，什么也做不了', '他想起前面一个被自己忽略的细节'],
  ['动手', '主角用一个具体的动作解决问题，不是靠说', '代价兑现，但结果和他想要的不一样'],
  ['余味', '事情结束了，有一样东西变了', '镜头停在一个物件或一个空位上']
];

function pickBeat(i, count) {
  const idx = Math.min(BEATS.length - 1, Math.round((i / Math.max(1, count - 1)) * (BEATS.length - 1)));
  return BEATS[idx];
}

function subjectOf(text) {
  const s = String(text || '').trim();
  if (!s) return '主角';
  // 人物小传常写成「小周｜想要的｜真正需要的｜他相信的谎言」。
  // 之前只按逗号句号切，遇到「｜」会把四层整段塞进【人物】行，
  // 出来的剧本第一行就是「【人物】小周｜想把钥、对手」，明显是脏数据。
  let first = s.split(/[，。、,;；｜|\n\r]/)[0].trim();
  if (first.length > 5) first = first.slice(0, 3);
  return first || '主角';
}

export function offlineOutline(draft) {
  const unit = unitOf(draft.type);
  const count = Number(draft.count) || 8;
  const who = subjectOf(draft.characters);
  const conflict = (draft.conflict || '主角想要的东西，恰好握在最不该握的人手里').split(/[。\n]/)[0];

  const lines = [];
  for (let i = 0; i < count; i++) {
    const [name, action, hook] = pickBeat(i, count);
    const t = name;
    const event = action.replace(/主角/g, who) + `；矛盾落在：${conflict.slice(0, 18)}`;
    lines.push(`第${i + 1}${unit}｜${t}｜${event}｜${hook}`);
  }
  return lines.join('\n');
}

export function offlineEpisode(draft, ep) {
  const unit = unitOf(draft.type);
  const who = subjectOf(draft.characters);
  const conflict = (draft.conflict || '还没有填核心冲突').split(/[。\n]/)[0];
  const lines = [
    '场1 内景 主要场景 日',
    `【人物】${who}、对手`,
    `（本场任务：把"${ep.title || '冲突'}"这件事直接摆到台面上，不铺垫）`,
    `（冲突点：${conflict}）`,
    '（建议收在这里：对手说一句让观众意外的话，主角不接话，只做一个动作）',
    '',
    '场2 内景 次要场景 夜',
    `【人物】${who}、身边人`,
    '（本场任务：让身边人动摇，把主角的处境再压一层）',
    '（建议收在这里：身边人离开，留下一个物件）',
    '',
    '场3 外景 街道 夜',
    `【人物】${who}`,
    '（本场任务：主角独自做决定，用一个具体动作表示"我不退了"）',
    `（本${unit}钩子：${ep.cliff || '抛出一个新信息，把观众推到下一' + unit}）`
  ];
  return lines.join('\n');
}

export function offlineContinue({ script, prevText, goal, targetWords, nextNo }) {
  const who = subjectOf(script.characters);
  const no = nextNo || 1;
  return [
    `场${no} 内景 承接上一场的地点 夜`,
    `【人物】${who}、对手`,
    `（承接点：上一段最后一句停在情绪最紧的地方，这里不要重新交代，直接接动作）`,
    `（本场任务：${goal || '把' + who + '逼到必须马上做选择的地步'}）`,
    '',
    `场${no + 1} 内景 同一空间 夜`,
    `【人物】${who}`,
    '（本场任务：主角做出选择，用一个动作落地，不解释理由）',
    '（收尾：留一个观众没料到的信息）'
  ].join('\n');
}

/** 三份交作业文书的离线兜底：用项目设定 + 大纲节拍拼出"及格线"版本（配好 Key 后重新生成更像人写的） */
export function offlineDocs(script, kind) {
  const unit = unitOf(script.type);
  const eps = script.episodes || [];
  const who = subjectOf(script.characters);
  const conflict = (script.conflict || '').split(/[。\n]/)[0] || '主角与对手在同一个目标上互不相让';

  if (kind === 'synopsis') {
    return [
      `${script.title || '未命名'}讲的是：${script.logline || who + '遇上了一件事，从此退不回来'}。`,
      eps.length
        ? `故事从「${eps[0].title || '开端'}」开始：${conflict}。`
        : `故事围绕${conflict}展开。`,
      eps.length > 2
        ? `中段层层收紧——${eps.slice(1, -1).slice(0, 5).map(e => e.title || '').filter(Boolean).join('、')}，每一步都在把${who}往更难的地方推。`
        : '',
      eps.length
        ? `结尾落在「${eps[eps.length - 1].title || '收束'}」上：${who}付出了代价，也拿到了答案。`
        : `结尾给出代价，也给出答案。`,
      `全片${eps.length}${unit}，${script.type}。`
    ].filter(Boolean).join('\n');
  }

  if (kind === 'bios') {
    const rows = String(script.characters || '').split('\n').map(s => s.trim()).filter(Boolean);
    if (!rows.length) {
      return '（生成页的人物一栏还是空的。建议按「名字｜他想要的｜他真正需要的｜他相信的谎言」一行一个填好，再重新生成小传。）';
    }
    return rows.map((r, i) => {
      const [name = '人物' + (i + 1), want = '', need = '', lie = ''] = r.split(/[｜|]/).map(x => (x || '').trim());
      return [
        `${name}：${want ? `他想要的是${want}` : '他要的东西还没有说出口'}。`,
        need ? `但在往前走的过程里，他真正需要的其实是${need}。` : '',
        lie ? `他一直相信${lie}——这正是他绕远路的原因。` : '',
        `到结尾，${name}要么放下这个执念，要么为它付出代价，剧本会给出答案。`
      ].filter(Boolean).join(' ');
    }).join('\n\n');
  }

  // statement（创作阐述）
  const first = Math.max(1, Math.ceil(eps.length / 3));
  const mid = eps.length - first - Math.max(1, Math.floor(eps.length / 3));
  return [
    '一、主题立意',
    `${script.title || '这部短片'}从"${conflict}"这件事切入，写的是${who}在"想要的"和"需要的"之间的错位。把它拍出来的理由很简单：这不是一个遥远的故事，它可能发生在任何一个观众身边。`,
    '二、叙事构思',
    `全片为${script.type || '短片'}体量，共${eps.length}${unit}，按三幕推进：前${first}${unit}建立人物与欲望；中段${mid > 0 ? mid + unit : ''}让冲突升级并逼出选择；最后${Math.max(1, Math.floor(eps.length / 3))}${unit}收束到代价与答案。关键转折放在中点，用一个具体事件把人物推到不能回头的位置。`,
    '三、视听语言',
    `影像基调${script.style ? `按"${script.style}"处理` : '以写实克制为主'}：多用固定机位与中近景，让表演和台词承担信息；光线随人物处境收紧或放开；声音上少用配乐，保留环境音，让安静本身成为压力。`,
    '四、风格参考与执行',
    '参考《海边的曼彻斯特》的克制表演方式，《重庆森林》对日常空间质感的处理。执行层面：场景控制在 ' + Math.min(Math.max(eps.length, 3), 8) + ' 个以内、主要演员 3-5 人、拍摄周期 3-5 天，学生团队可以完成。'
  ].join('\n\n');
}

/** 批语改稿离线兜底：无法真改稿，但把批语拆成逐条行动清单（诚实告知需配 Key 才能自动改） */
export function offlineRevise(feedback) {
  const lines = String(feedback || '').split(/\n|。|；/).map(s => s.trim())
    .filter(s => s.length > 3);
  if (!lines.length) {
    return '【条目 1】\n问题：批语是空的\n原文：（无）\n改为：（无）';
  }
  return lines.slice(0, 10).map((line, i) =>
    [
      `【条目 ${i + 1}】`,
      `问题：${line}`,
      '原文：（离线模式无法定位——配好 Key 后重新生成，会给出可自动替换的原句）',
      '改法：按这条批语人工找到对应段落修改；建议先用「交稿检查」看格式类问题是否也在其中'
    ].join('\n')
  ).join('\n\n---\n\n');
}
