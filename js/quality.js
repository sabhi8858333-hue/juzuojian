/**
 * 生成结果的自检。
 *
 * 分三层，越往下越"软"：
 *   1. 格式错误（block）—— 抄说明、引号台词、小说体、台词断行。必须改，否则不能算剧本。
 *   2. AI 味（warn）—— 总结腔、模板化描写、翻译腔、情绪直说、解释过度。规则来自去 AI 味技能包。
 *   3. 人味评分（0–10）—— 留白 / 长短句呼吸 / 颗粒度细节 / 解释过度反向扣分。
 *
 * 第 3 层借鉴「人味配方评分量规」的做法：每项都有"过度注入上限"，
 * 不然短句砸太多会变成电报体，细节堆太密会变成流水账——用配方治 AI 味，
 * 用力过猛本身就会变成新的模板味。
 */

/* ---------------- 第一层：格式错误 ---------------- */

const META_ECHO = /内景\/外景|（正文：|不要重复上面|以下是|本场完|希望满意/;

/**
 * 模型在正文里"自言自语"：发现自己写错、说要重来、解释刚才那段。
 * 实测真的出现过——一次生成里混进了「嗯，等等——我刚才正文里混进了一个英文，
 * 改掉重来」，质检还判了一次通过。这一段绝不能留在剧本里。
 */
const META_SELF = /(^|\n)[ \t]*(?:嗯[，,]\s*)?等等[—，,、]+\s*我|(^|\n)[ \t]*(?:抱歉|对不起)[，,]?\s*(?:我)?(?:刚才|上面|前面|重写|写错)|(^|\n)[ \t]*改掉重来|(^|\n)[ \t]*让我(?:重新)?(?:写|来)(?:一遍)?|(^|\n)[ \t]*我重新写|(^|\n)[ \t]*刚才(?:那段|正文|写错)/;

/** 连续 5 个以上英文字母，多半是模型串词（herself / something 这类） */
const STRAY_EN = /[A-Za-z]{5,}/;

/**
 * 砍掉模型插在正文里的自我修正。
 * 只砍明确的自指句式，不碰台词里正常的"等等"。
 * 返回 { text, cut }，cut 为 true 表示动过刀。
 */
export function stripMetaNarration(raw) {
  const text = String(raw || '');
  const m = text.match(META_SELF);
  if (!m || m.index === undefined) return { text, cut: false };
  let head = text.slice(0, m.index).trimEnd();
  // 顺手去掉截断处残留的分隔线
  head = head.replace(/\n?\s*-{3,}\s*$/, '').trimEnd();
  // 砍完如果剩得太少，说明整段都是废话，原样返回让质检去报
  if (head.replace(/\s/g, '').length < 80) return { text, cut: false };
  return { text: head, cut: true };
}
/**
 * 台词引号：引号前面必须紧挨着冒号或"说/道/问/答"。
 * 不能见到引号就报——叙述里引用一个标题（把"末班地铁"这件事）是正常的。
 */
const QUOTED = /(?:[：:]|说|道|问|答|喊|叫)\s*[“"][^”"\n]{2,}[”"]/;
const NOVEL_STYLE = /(他说|她说|他问|她问)\s*[:：]/;
const CLOSING = /(再见|重新开始|新的开始|明天会更好|让我们|这一刻，他明白)[。！!…]*\s*$/;

/** 离线骨架里的说明性括号，不是叙述 */
const NOTE_PAREN = /本场任务|冲突点|建议收在|本场钩子|这一场|本场结束|提示/;

/* ---------------- 第二层：AI 味六类病灶 ---------------- */

/** ① 总结腔：替读者把结论说出来（红队评审裁定：与此同时/不仅如此/此外/值得注意的是在剧本对白中属正常人类用语，回滚不检） */
const P_SUMMARY = /(他|她|我)(意识到|感到|明白|知道|发现)了?(事情|问题|自己|一切)|这意味着|换句话说|总而言之|总之|显然|毫无疑问|不难看出|由此可见|事实上|在某种意义上/;

/** ② 模板化描写：现成的"情绪贴纸" */
const P_TEMPLATE = /(眼中|眼底|眼里)(闪过|泛起|划过)|嘴角(勾起|扬起|浮起)(一抹|一丝)|心中(涌起|泛起|升起)(一股|一丝)|脸上(露出|浮现)(一抹|一丝)|眼神变得|空气(仿佛|好像|似乎)(凝固|安静)|时间(仿佛|好像|似乎)(静止|停住)|心脏漏跳|一丝(苦涩|落寞|欣慰|无奈)/;

/** ③ 翻译腔：英文句式直译 */
const P_TRANSLATE = /(天啊|哦天哪|我的天|上帝啊|老天爷啊)|多么.{0,8}(啊|呀)[。！!]|真是.{0,8}(呀|的一天)|一个.{1,6}的男人|那个.{1,6}的女人/;

/** ④ 情绪直说：说情绪，而不是让情绪发生 */
const P_TELL = /(感到|觉得|显得|看起来)(非常|十分|无比|格外|有些|有点)?(愤怒|悲伤|难过|害怕|恐惧|失落|孤独|绝望|开心|幸福|委屈|尴尬|紧张|焦虑)|(他|她)(很|非常|十分)(难过|生气|害怕|开心|失落|愤怒)/;

/** ⑤ 解释过度：把潜台词讲透 */
const P_EXPLAIN = /，(因为|其实|说明)(他|她)(其实|心里|内心)|这说明(他|她)|之所以.{0,12}是因为|他的意思是|她想说的是/;

/** ⑥ AI 高频虚词（红队裁定：极其/格外地在剧本对白中常见回滚，保留深深地） */
const P_AIWORD = /仿佛|不禁|缓缓|倏然|空气中弥漫|心中五味杂陈|眸子|嘴角勾起一抹|深深地/;

/**
 * ⑦ 伪文学腔：比"仿佛/不禁"更隐蔽的一类 AI 味。
 * 表现是台词端着、装深沉、每句都像在念箴言。实测里最常出现的几种：
 *   "我是谁不重要，重要的是你要早点休息"
 *   "你不必问我，我也只是个过客"
 *   "有些话不用说出来"
 */
const P_PSEUDO = /我是谁(并)?不重要|重要的(是|从来不是)|(你)?不必(问我|知道|说)|(我也)?只是个?(过客|路人|乘客|普通人|小人物|无名之辈)|有些(事|话)(不必|不用)(说|问)|(你)?不需要(知道|问)|该懂的(你)?都懂|你会明白的|以后你就知道了|你不懂/;

/**
 * ⑧ 括号里写的是情绪不是动作。
 * 格式对但内容错：括号该放"揉眼睛、递牛奶、推开门"，
 * 写成"微笑、目光坚定、欲言又止"就成了表演提示，演员没法照着演。
 */
const P_EMOCUE = /[（(](微笑|苦笑|冷笑|目光坚定|眼神复杂|欲言又止|沉默片刻|叹气|无奈地?|深情地?|温柔地?|淡淡地?|苦涩地?|犹豫了?一下|若有所思)[）)]/;

/**
 * ⑨ 导演旁白：剧本是给人演的，不是给镜头写的。
 * "画面定格在……""镜头缓缓拉远"这类是分镜的事，混进正文就说明在写成片效果。
 */
const P_DIRECTOR = /画面定格|镜头(缓缓)?(拉远|推进|摇|移|停)|配乐|画外音|字幕(浮现|打出)|淡出|淡入/;

const AI_RULES = [
  { code: 'summary', re: P_SUMMARY, msg: '总结腔：直接把结论说出来了，改成让观众自己看出来', fix: '「他意识到事情不对」→「他停下来，又把那行字看了一遍」' },
  { code: 'template', re: P_TEMPLATE, msg: '模板化描写：用了被用烂的情绪贴纸', fix: '「眼中闪过一丝怒意」→「他把杯子放下，指节抵着桌面」' },
  { code: 'translate', re: P_TRANSLATE, msg: '翻译腔：中文口语不这样讲', fix: '「天啊，这怎么可能」→「这不可能。」' },
  { code: 'tell', re: P_TELL, msg: '情绪直说：写了"他很难过"，而不是让人看见他难过', fix: '「他感到无比失落」→「他在门口站了会儿，才想起自己没带钥匙」' },
  { code: 'explain', re: P_EXPLAIN, msg: '解释过度：把潜台词讲透了，观众没得猜', fix: '删掉"因为/其实"那半句，让动作自己说话' },
  { code: 'aiword', re: P_AIWORD, msg: 'AI 腔用词（仿佛/不禁/缓缓/眸子…），换成具体动作', fix: '删掉，或换成能拍出来的动作' },
  { code: 'pseudo', re: P_PSEUDO, msg: '台词在装深沉（"我是谁不重要""我只是个过客"），像念箴言而不是人在说话', fix: '让人物说具体的事：「你哪站的？」「我坐过头了。」' },
  { code: 'emocue', re: P_EMOCUE, msg: '括号里写的是情绪不是动作，演员没法照着演', fix: '「（微笑）」→「（把牛奶推过去）」；「（目光坚定）」→「（把手机扣在桌上）」' },
  { code: 'director', re: P_DIRECTOR, msg: '写成了导演旁白（画面定格/镜头拉远），那是分镜的活', fix: '删掉这句，换成人物在画面里的一个具体动作' }
];

/* ---------------- 通用解析 ---------------- */

function linesOf(text) {
  return String(text || '').split(/\r?\n/).map(l => l.trim()).filter(Boolean);
}

function dialoguesOf(text) {
  const out = [];
  for (const line of String(text).split(/\r?\n/)) {
    const t = line.trim();
    if (!t) continue;
    // 以括号开头的整行是说明（离线骨架的"（本场任务：…）"），不是台词
    if (/^[（(]/.test(t)) continue;
    const m = t.match(/^[^\s：:]{1,8}\s*(?:（[^）]*）)?\s*[：:]\s*(.+)$/);
    if (!m) continue;
    // 冒号后面可能还有一层"（情绪）"，比对重复时要剥掉，否则同句不同情绪会被当成两句
    out.push(m[1].replace(/^[（(][^）)]{0,20}[）)]\s*/, '').trim());
  }
  return out;
}

/** 叙述行（排除场次头、人物行、台词行） */
function narrationOf(text) {
  return linesOf(text).filter(l => {
    if (/^(场\s*\d+|第\s*\d+\s*场)/.test(l)) return false;
    if (/^【.*】$/.test(l)) return false;
    if (/^[^\s：:]{1,8}\s*(?:（[^）]*）)?\s*[：:]/.test(l)) return false;
    return true;
  });
}

/* ---------------- 第三层：人味评分 ---------------- */

/**
 * 四项打分，满分 10。
 * 刻意不用"越极端越高分"的算法：每一项都设了上限，超了反而扣，
 * 因为堆配方堆出来的东西，读起来一样假。
 */
function scoreHuman(text) {
  const lines = linesOf(text);
  const narr = narrationOf(text);
  const body = narr.join('');
  const chars = body.replace(/\s/g, '').length || 1;

  const dims = {};

  /* 1. 留白（0–3）：结尾停在动作/画面上，而不是总结 */
  const tail = lines.slice(-2).join('');
  // 结尾写成"画面定格在…""镜头拉远"是导演旁白，不是戏；直接不给分
  const tailIsDirector = P_DIRECTOR.test(tail);
  const tailIsAction = !tailIsDirector && !!tail
    && !/(明白|知道|意识到|终于|从此|原来|这就是)/.test(tail)
    && /(把|走|站|坐|转|推|拉|放|看|关|开|停|笑|低头|抬头|回头)/.test(tail);
  const summaryCount = (body.match(P_SUMMARY) || []).length;
  let blank = 3;
  if (tailIsDirector) blank = 0;
  else if (!tailIsAction) blank -= 1.2;
  blank -= Math.min(summaryCount * 0.5, 1.8);
  dims.blank = Math.max(0, Math.round(blank * 10) / 10);

  /* 2. 长短句呼吸（0–2.5）：要有明显短句，但不能全是短句 */
  const sentLens = body.split(/[。！？!?…]/).map(s => s.replace(/\s/g, '').length).filter(n => n > 0);
  const shortN = sentLens.filter(n => n <= 8).length;
  const longN = sentLens.filter(n => n >= 25).length;
  const shortPerK = (shortN / chars) * 1000;
  let rhythm = 1.2;
  if (shortN >= 2 && longN >= 1) rhythm = 2.5;
  else if (shortN >= 1) rhythm = 1.8;
  else if (longN >= 3) rhythm = 1.0;
  if (shortPerK > 12) rhythm -= 0.5;          // 短句砸太密，变电报体
  if (sentLens.length === 0) rhythm = 0;
  dims.rhythm = Math.max(0, Math.round(rhythm * 10) / 10);

  /* 3. 颗粒度细节（0–2.6）：能看见/听见/闻到的东西 */
  const SENSE = /(声|响|吱|咔|哐|嗡|铃|噪|气味|味道|香|臭|烟|汗|冷|热|烫|凉|硬|软|糙|湿|粘|光|影|灯|暗|亮|灰)/g;
  const senseHits = (body.match(SENSE) || []).length;
  const sensePerK = (senseHits / chars) * 1000;
  let detail = 0;
  if (sensePerK >= 12) detail = 2.6;
  else if (sensePerK >= 7) detail = 2.0;
  else if (sensePerK >= 3) detail = 1.3;
  else if (sensePerK >= 1) detail = 0.7;
  if (sensePerK > 45) detail -= 0.5;          // 细节堆太满，变流水账
  if (tailIsDirector) detail -= 0.8;          // 用镜头语言凑出来的"细节"，不算
  dims.detail = Math.max(0, Math.round(detail * 10) / 10);

  /* 4. 不解释（0–1.9）：解释过度、装深沉、情绪括号，都算没忍住 */
  const explainN = (body.match(P_EXPLAIN) || []).length
    + (String(text).match(P_PSEUDO) || []).length
    + (String(text).match(P_EMOCUE) || []).length;
  dims.restraint = Math.max(0, Math.round((1.9 - Math.min(explainN * 0.6, 1.9)) * 10) / 10);

  const total = dims.blank + dims.rhythm + dims.detail + dims.restraint;
  return { score: Math.round(total * 10) / 10, dims };
}

/**
 * 括号动作是不是在机械填表。
 * 提示词要求"每句台词前面必须有一个具体动作"，能力弱的模型会理解成
 * "每句台词都挂个括号"，于是出现满屏「（微笑）（目光坚定）」。
 * 真实剧本里，动作是长在台词里的，不需要句句标注。
 */
function cueDensityOf(text) {
  const dlg = String(text).split(/\r?\n/)
    .map(l => l.trim())
    .filter(l => !/^[（(]/.test(l))
    .filter(l => /^[^\s：:]{1,8}\s*(?:（[^）]*）)?\s*[：:]/.test(l));
  if (dlg.length < 4) return 0;
  const withCue = dlg.filter(l => /（[^）]*）|\([^)]*\)/.test(l)).length;
  return withCue / dlg.length;
}

/* ---------------- 对外 ---------------- */

/**
 * @param {string} text 生成的剧本正文
 * @returns {{ok:boolean, chars:number, issues:{code:string,msg:string,level:string,fix?:string}[],
 *            human:{score:number,dims:object,tips:string[]}}}
 */
export function checkScript(text) {
  const t = String(text || '');
  const issues = [];
  const push = (code, msg, level, fix) => issues.push({ code, msg, level, fix });

  /* --- 格式：必须改 --- */
  if (!/(^|\n)\s*(?:场\s*\d+|第\s*\d+\s*场)/.test(t)) {
    push('no-scene', '没有场次行，应该以「场1 内景 地点 日」开头', 'block');
  }
  if (META_ECHO.test(t)) push('meta', '把提示里的格式说明当成正文写进去了', 'block', '删掉这类说明文字，只留戏');
  if (META_SELF.test(t)) {
    push('self', '模型在正文里自言自语（说要重写、解释刚才那段），这不是戏', 'block',
      '把"嗯，等等""改掉重来"之后那一段整段删掉');
  }
  const stray = t.match(STRAY_EN);
  if (stray) {
    push('english', `正文里混进了英文词「${stray[0]}」，应该是中文`, 'warn', '换成中文说法');
  }
  if (QUOTED.test(t)) {
    push('quote', '台词混在叙述句里用了引号，剧本里台词要单独成行', 'block',
      '把「她低声说：“别走。”」拆成两行——「角色名：（低声）别走。」');
  }
  if (NOVEL_STYLE.test(t)) {
    push('novel', '写成了小说体（"他说：……"），应该是「角色名：（动作）台词」', 'block',
      '删掉"他说/她说"，直接写人物名');
  }

  // 台词断行：冒号后面直接换行，说明格式散架了
  if (/(^|\n)[^\n]{0,20}[：:]\s*(?=\n|$)/.test(t)) {
    push('broken', '台词格式断了：冒号后面换行了，应该是「角色名：（动作）台词」写在同一行', 'block');
  }

  // 台词重复：只盯 4 个字以上的，像"嗯""好"这种口头应答不算问题
  const seen = new Map();
  for (const d of dialoguesOf(t)) {
    if (d.length < 4) continue;
    seen.set(d, (seen.get(d) || 0) + 1);
  }
  const dup = [...seen.entries()].filter(([, n]) => n > 1);
  if (dup.length) {
    push('dup', '同一句台词出现了多次：' + dup.map(([d, n]) => `「${d}」×${n}`).join('、'), 'block');
  }

  if (CLOSING.test(t)) push('ending', '结尾在做总结或收束，应该停在具体动作上', 'block');

  /* --- 格式细节：模型常犯的两处变形 --- */
  // 整段叙述被括号包起来：（车厢内，灯光下，他坐着）
  // 但离线的"（本场任务：…）"是说明，不算
  const parenLine = String(t).match(/^[（(][^）)\n]{15,}[）)]\s*$/m);
  if (parenLine && !NOTE_PAREN.test(parenLine[0])) {
    push('paren', '整段叙述被括号包起来了，括号只用来标动作，不包整句叙述', 'block',
      '删掉括号，让叙述直接成行');
  }
  // 【人物】行抄了设定
  const castLine = (t.match(/【人物】(.+)/) || [])[1] || '';
  if (/(\d+岁|性格|习惯|身份|职业|大三|大二|大一|学生|看起来同岁)/.test(castLine)) {
    push('castinfo', '【人物】这一行只该写名字，现在把设定抄进去了', 'warn',
      '改成「【人物】陈默、林晚」');
  }

  /* --- AI 味：建议改 --- */
  for (const rule of AI_RULES) {
    const m = t.match(rule.re);
    if (m) push(rule.code, `${rule.msg}（命中「${m[0].slice(0, 12)}」）`, 'warn', rule.fix);
  }

  /* --- 篇幅 --- */
  const chars = t.replace(/\s/g, '').length;
  if (chars < 150) push('short', `篇幅偏短（${chars} 字），可能没写完`, 'warn');

  /* --- 学生作业死亡清单（来自 screenwriting-mastermethod）--- */
  // 死法 7：有对白的角色超过 4 个，观众脸盲
  const speakers = new Set();
  for (const line of String(t).split(/\r?\n/)) {
    const l = line.trim();
    if (/^[（(]/.test(l)) continue;
    const m = l.match(/^([^\s：:]{1,8})\s*(?:（[^）]*）)?\s*[：:]/);
    if (m && !/^(场|第)/.test(m[1])) speakers.add(m[1]);
  }
  if (speakers.size > 4) {
    push('toomany', `有对白的角色 ${speakers.size} 个，超过 4 个观众会脸盲`, 'warn',
      '把两个角色合并成一个，或用动作标签区分（参考《七武士》给每人贴一个固定动作）');
  }

  // 死法 2：台词太满。一页剧本超过 200 字对白就是满，这里按占比判断
  const dlgChars = dialoguesOf(t).join('').replace(/\s/g, '').length;
  if (chars > 200 && dlgChars / chars > 0.65) {
    const pct = Math.round((dlgChars / chars) * 100);
    push('toofull', `台词占了全文 ${pct}%，太满了，动作没地方站`, 'warn',
      '删掉三分之一对白，每三句之间插一个动作，让角色说半句');
  }

  /* --- 机械填表：每句台词都挂一个括号 --- */
  if (cueDensityOf(t) > 0.85) {
    push('cuedump', '每句台词都套了一个括号动作，像在填表；动作要长在台词里，不必句句标注', 'warn',
      '把其中几句的括号去掉，让动作写进叙述行，或者干脆让它发生');
  }

  /* --- 人味评分 --- */
  const human = scoreHuman(t);
  const tips = [];
  if (human.dims.blank < 1.8) tips.push('结尾别总结，停在一个动作或物件上（不要写"画面定格"）');
  if (human.dims.rhythm < 1.8) tips.push('长短句要错开：关键转折处用一句极短句砸下去');
  if (human.dims.detail < 1.3) tips.push('补具体声音或手上的东西，替掉抽象气氛');
  if (human.dims.restraint < 1.3) tips.push('删掉"因为/其实"这类解释，也别让人物说箴言');
  if (cueDensityOf(t) > 0.85) tips.push('少给台词挂括号，动作可以单独成行');

  // 每条 AI 味问题都往下压一点分：形式分再高，命中病灶也不能算好人味
  const warnN = issues.filter(i => i.level !== 'block' && i.code !== 'short').length;
  const adjusted = Math.max(0, Math.round((human.score - warnN * 0.35) * 10) / 10);

  const hasBlock = issues.some(i => i.level === 'block');
  return { ok: !hasBlock, chars, issues, human: { ...human, score: adjusted, raw: human.score, tips } };
}

/** 给界面用的一句话摘要 */
export function summarizeIssues(issues) {
  if (!issues || !issues.length) return '';
  const blocks = issues.filter(i => i.level === 'block');
  const warns = issues.filter(i => i.level !== 'block');
  const part = arr => arr.map(i => i.msg).join('；');
  if (blocks.length && warns.length) return `必须改：${part(blocks)}。另外：${part(warns)}`;
  return part(blocks.length ? blocks : warns);
}

/**
 * 把质检结果拼成一段可回喂给模型的修改要求。
 * 用于「按问题重写」：与其让模型自由发挥，不如告诉它具体哪几处不合格。
 */
export function buildFixBrief(result, originalText) {
  const bad = (result.issues || []).filter(i => i.code !== 'short');
  if (!bad.length && result.human.score >= 8) return '';
  const lines = ['下面这场戏有几处不合格，只修正、不改情节走向，保持相同的输出格式重写一遍。', ''];
  for (const i of bad) {
    lines.push(`- ${i.msg}`);
    if (i.fix) lines.push(`  改法示例：${i.fix}`);
  }
  if (!bad.length) {
    lines.push('- 没有硬错误，但整段读起来太整齐、太顺，像算出来的。');
    lines.push('  把其中一两处说得太顺的地方打散：加一个沉默、一次打断，或一个没头没尾的动作。');
  }
  lines.push('', '【原稿】', String(originalText || '').trim());
  return lines.join('\n');
}

/* ---------------- 交稿检查：格式规范 + 时长匹配 + 主题覆盖（编导学生交作业用） ---------------- */

/** 交稿前体检：返回 [{ id, ok, level, msg }]，level: 'block'=建议必须处理，'warn'=提醒 */
export function checkSubmission(script) {
  const eps = script.episodes || [];
  const fullText = eps.map(e => e.content || '').join('\n\n');
  const out = [];
  const add = (id, ok, level, msg) => out.push({ id, ok, level, msg });

  // 1. 场次行规范：场N + 内外景 + 时间
  const slugRe = /^场\s*\d+\s*(?:内景|外景|内|外)\s*\S+\s*(?:日|夜|晨|黄昏|清晨|傍晚)/;
  const epsWithSlug = eps.filter(e => slugRe.test((e.content || '').trim()));
  const badSlug = eps.length - epsWithSlug.length;
  add('slug',
    eps.length > 0 && badSlug === 0,
    badSlug > eps.length / 2 ? 'block' : 'warn',
    badSlug === 0
      ? `${eps.length} 场全部有规范的场次行（场N 内景/外景 地点 日/夜）`
      : `${badSlug}/${eps.length} 场缺规范场次行——应为「场1 内景 地点 日」这类格式，转分镜识别靠它`);

  // 2. 场次编号连续
  const nums = [];
  for (const e of eps) {
    const m = (e.content || '').match(/场\s*(\d+)/);
    if (m) nums.push(Number(m[1]));
  }
  const broken = nums.some((n, i) => i > 0 && n !== nums[i - 1] + 1);
  add('seq', !broken, 'warn', broken ? '场次编号不连续——转分镜前检查有没有跳号或重号' : '场次编号连续');

  // 3. 空场
  const emptyEps = eps.filter(e => !(e.content || '').trim()).length;
  add('empty', emptyEps === 0, emptyEps ? 'warn' : 'ok', emptyEps ? `${emptyEps} 场正文为空` : '没有空场');

  // 4. 台词量（全无台词的剧本大概率是散文）
  const dialogue = (fullText.match(/^[^\n：:]{1,8}[：:]/gm) || []).length;
  add('dialogue', dialogue >= Math.max(1, eps.length), dialogue === 0 && eps.length > 0 ? 'block' : 'ok',
    dialogue === 0 ? '全片没有台词行（"名字：台词"或引号对白）——确认不是写成了小说' : `台词行约 ${dialogue} 处`);

  // 5. 时长匹配：TYPE_PRESETS.minutes × 约 250 字/分钟（剧本口播密度）
  const preset = TYPE_PRESETS_DRAFTLESS(script.type);
  if (preset) {
    const words = fullText.replace(/\s/g, '').length;
    // 正文太短（明显不是完整稿）时跳过时长判断，别拿抽查小样本吓人
    if (words < 300) {
      add('length', true, 'ok', `正文 ${words} 字，太短，跳过时长匹配（完整稿再跑一次体检）`);
    } else {
    const target = preset.minutes * 250;
    const ratio = target ? words / target : 0;
    const off = ratio < 0.6 || ratio > 1.4;
    add('length', !off, off ? 'warn' : 'ok',
      off
        ? `正文 ${words} 字，按${script.type}约 ${target} 字（${preset.minutes} 分钟）估算偏差较大（${Math.round(ratio * 100)}%）——确认时长档位选对没有`
        : `正文 ${words} 字，与${script.type}的时长档位匹配`);
    }
  }

  // 6. 主题覆盖：选中的题材关键词在正文/大纲的命中率（比赛命题最怕写飞）
  const genres = script.genres || [];
  if (genres.length) {
    // 降级匹配：先全词（"非遗传承"），再前两字（"非遗"——正文常写成"非遗班"而不是完整题材词）
    const hitAt = g => fullText.includes(g) || (g.length >= 3 && fullText.includes(g.slice(0, 2)));
    const hit = genres.filter(g => hitAt(g)).length;
    const ratio = hit / genres.length;
    const miss = genres.filter(g => !hitAt(g));
    add('theme', ratio >= 0.5, ratio === 0 ? 'block' : 'warn',
      ratio >= 0.5
        ? `题材「${genres.join('、')}」在正文里都有落点`
        : `题材「${miss.join('、')}」在正文里一次都没出现——比赛命题作品最怕写飞，检查主题是否贯穿`);
  }

  // 7. 人物一致性：人物栏（每行「名字｜他想要的｜他真正需要的｜他相信的谎言」）与正文说话人双向比对
  const charsRaw = String(script.characters || '').trim();
  const castNames = [];
  for (const line of charsRaw.split(/\r?\n/)) {
    const t = line.trim();
    // 保守提取：只认带「｜/|」分隔的行（第一段是人名），散文格式整栏跳过
    if (!t || !/[｜|]/.test(t)) continue;
    const name = t.split(/[｜|]/)[0].trim();
    if (name && name.length <= 8) castNames.push(name);
  }
  if (!castNames.length) {
    add('cast', true, 'ok', charsRaw ? '人物栏是散文格式，跳过一致性核对' : '人物栏为空，跳过一致性核对');
  } else {
    // 正文说话人：行首「名字：」口径与 dialogue 检查一致（名字 ≤8 字，说明行/场次头不算）
    const speakers = new Set();
    for (const line of fullText.split(/\r?\n/)) {
      const l = line.trim();
      if (/^[（(]/.test(l)) continue;
      const m = l.match(/^([^\s：:]{1,8})\s*(?:（[^）]*）)?\s*[：:]/);
      if (m && !/^(场|第)/.test(m[1])) speakers.add(m[1]);
    }
    const castSet = new Set(castNames);
    const stray = [...speakers].filter(n => !castSet.has(n));
    const missing = castNames.filter(n => !speakers.has(n));
    const parts = [];
    if (stray.length) parts.push(`正文出现但设定里没有的人：${stray.join('、')}——要么补进人物栏，要么检查是不是写飞了`);
    if (missing.length) parts.push(`设定里的人物全剧没出场：${missing.join('、')}`);
    add('cast', parts.length === 0, parts.length ? 'warn' : 'ok',
      parts.length ? parts.join('；') : `人物栏 ${castNames.length} 人与正文说话人一致`);
  }

  return out;
}

/** 时长档位查询（避免与 store.js 循环依赖，就地小表） */
function TYPE_PRESETS_DRAFTLESS(type) {
  const table = {
    '3分钟短片': { minutes: 3 }, '片段练习': { minutes: 4 }, '5分钟短片': { minutes: 5 },
    '10分钟短片': { minutes: 10 }, '15分钟短片': { minutes: 15 }, '30分钟短片': { minutes: 30 },
    '竖屏短剧': { minutes: 3 }, '独幕剧': { minutes: 20 }
  };
  return table[type] || null;
}

/** 交稿检查 → 汇总文本（复用现有 summarize 口径） */
export function summarizeSubmission(items) {
  const bad = items.filter(i => !i.ok && i.level === 'block');
  const warn = items.filter(i => !i.ok && i.level !== 'block');
  if (!bad.length && !warn.length) return '交稿检查全部通过，可以交了。';
  return [
    bad.length ? '必须处理：' + bad.map(i => i.msg).join('；') : '',
    warn.length ? '提醒：' + warn.map(i => i.msg).join('；') : ''
  ].filter(Boolean).join('\n');
}
