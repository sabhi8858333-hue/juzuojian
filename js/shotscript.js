/**
 * AI 短剧镜头脚本：把剧本改写成「一镜一条、能直接喂给视频模型」的脚本。
 *
 * 和「AI 短剧化」（按场补空间/定妆）的区别：
 *   那个改完还是一篇剧本，模型得自己猜怎么分镜；
 *   这个直接输出镜头表，每一镜都写清空间、画面里发生的变化、光线、怎么接到下一镜。
 *
 * 为什么必须有「变化」这一栏：
 *   视频模型默认把画面生成成一张会呼吸的照片——人站着、镜头不动、光不变。
 *   用户说的"画面不会转换变幻"就是这么来的。每一镜强制写一种变化
 *   （位置变化 / 镜头运动 / 光影变化 / 景别视角变化），画面才会动。
 *
 * 台词逐字校验：模型很爱顺手改词，改完口型和字幕全对不上，所以解析后
 * 拿原文核对，对不上的标出来。
 */
import { SHOT_SIZES, SHOT_CAMERAS } from './shot-recipes.js';
import { chunkScript, extractJsonArray } from './shotlist.js';

/* ---------------- 字段规整 ---------------- */

const SIZE_ALIAS = {
  远景: '远景', 大全景: '大全景', 全景: '全景', 中景: '中景', 中近景: '中近景',
  近景: '近景', 特写: '特写', 大特写: '大特写',
  中全景: '中景', 中近: '中近景', 半身: '中近景', 脸部: '特写', 局部: '特写'
};

const CAMERA_ALIAS = {
  固定: '固定', 固定镜头: '固定', 定镜: '固定', 静止: '固定', 固定机位: '固定',
  推: '推', 推近: '推', 缓推: '推', 推镜: '推', 缓慢推近: '推',
  拉: '拉', 拉远: '拉', 拉镜: '拉',
  摇: '摇', 摇镜: '摇', 横摇: '摇',
  移: '移', 横移: '移', 平移: '移', 推轨: '移',
  跟: '跟', 跟拍: '跟', 跟随: '跟',
  升降: '升降', 升: '升降', 降: '升降',
  环绕: '环绕', 环拍: '环绕', 旋转: '环绕',
  手持: '手持', 手抖: '手持',
  甩: '甩', 甩镜: '甩',
  变焦: '变焦', 急推: '变焦'
};

function pickEnum(value, alias, fallback) {
  const v = String(value || '').trim();
  if (!v) return fallback;
  if (alias[v]) return alias[v];
  for (const key of Object.keys(alias)) {
    if (v.includes(key)) return alias[key];
  }
  return fallback;
}

function num(v, fallback = 0) {
  const n = Number(String(v == null ? '' : v).replace(/[^\d.]/g, ''));
  return Number.isFinite(n) ? n : fallback;
}

/* ---------------- 提示词 ---------------- */

/**
 * 生成一次「镜头脚本」的提示词。
 *
 * @param {object} o
 * @param {string} o.text          这一次要处理的剧本片段
 * @param {number} o.targetSeconds 这一段大约该占多少秒（按全局时长摊下来的）
 * @param {boolean} o.vertical     竖屏短剧：单镜更短、构图更近
 * @param {number} o.fromScene     场次编号起点
 * @param {'standard'|'fine'} o.detail 描写颗粒度：fine 会要求前景/主体/背景三层与材质细节
 */
export function buildShotScriptPrompt({ text, targetSeconds = 60, vertical = false, fromScene = 1, sceneLabel = '', detail = 'standard', extra = '' }) {
  const minDur = vertical ? 2 : 3;
  const maxDur = vertical ? 5 : 6;
  const fine = detail === 'fine';
  // 按"这一段有多少内容"给一个上限：中文剧本大约 30 字能撑一镜。
  // 只按目标时长算的话，300 字配 5 分钟会要求 60 多镜，模型只能硬编。
  const byContent = Math.max(3, Math.round(String(text || '').length / 30) + 2);
  const bySeconds = Math.max(3, Math.round(targetSeconds / (vertical ? 3.5 : 4.5)));
  const approx = Math.min(bySeconds, byContent);

  return [
    '【任务】把下面这段剧本改写成「AI 短剧镜头脚本」——一镜一条，导演拿着能拍，',
    'AI 视频工具（即梦 / 可灵）拿着能直接生成。',
    '读你这份脚本的是视频模型：它没有生活常识，也没有记忆。你不写出来，它就随机猜，',
    '于是每一条都长得不一样，剪在一起就卡壳、抽象、接不上。',
    ...(extra ? ['', '【全片设定 · 必须遵守】', extra] : []),
    '',
    '【分镜的第一件事：想清楚这一镜在干什么】',
    '一镜只做一件事。检验标准：能用一句带动词的话说清这一镜，说不清就是没写明白。',
    '把每一场拆成这五类镜头，缺哪一类就补哪一类（这是分镜好不好看的分水岭）：',
    '  ① 定场镜：先让观众知道这是哪、谁在、什么时辰。每场第一镜必须是它。',
    '  ② 主体镜：这场戏的核心动作或核心台词。数量最多。',
    '  ③ 反应镜：听的人怎么反应。反应往往比说话更有戏——每 1–2 句台词至少配一个。',
    '  ④ 插入镜：一个物件或局部把情绪落地（钥匙、手指、门缝的光、行李箱拉链）。',
    '  ⑤ 收尾镜：留一口气。每场最后一镜可以是一个空镜或背影。',
    '拆多少镜，按内容算，不按字数算：',
    '  · 一句台词至少一镜；一次"动作 + 对方反应"至少两镜；一次情绪转折至少三镜。',
    '  · 1 分钟的戏大约 8–14 镜。几十秒只有一镜，观众会觉得"没拍"。',
    '  · 不许把一整段动作塞进一镜——那是把镜头当摄像机，不是当导演。',
    '',
    '【轴线与视线：剪起来才不跳】',
    '同一场对话，两个人的左右关系必须固定：A 在画面左，就整场都在左。越轴观众会以为换地方了。',
    '视线要接得住：A 看向画面右，下一镜 B 就要从画面左看回来。',
    '每镜写清"视线看向哪"，这一栏不是可选项——它是接戏的绳。',
    '',
    '【这一镜的画面要"一眼看得懂"】',
    '它可能会被做成一张定帧图，也可能交给视频模型，所以画面必须是一个能读懂的瞬间：',
    '谁、在哪、在做什么，三件事同框可见。',
    '不要写跨越很长时间的描述（"他慢慢走过来，想了很久，终于开口"）——',
    '挑最能说明问题的那个瞬间写，剩下的交给下一镜。',
    '',
    '【最要紧：每一镜都要有「变化」】',
    '视频模型默认会把画面生成成一张"会呼吸的照片"——人站着、镜头不动、光不变。',
    '所以每一镜必须至少写一种画面内的变化，四选一：',
    '  ① 人或物的位置变化：手从口袋掏出钥匙，放到桌沿',
    '  ② 镜头运动：从门口缓慢推近到脸上',
    '  ③ 光影变化：车灯扫过墙面 / 灯闪了一下 / 云把太阳遮住',
    '  ④ 景别或视角变化：从全景切到手部特写 / 从背后绕到正面',
    '"变化"这一栏不许写"无"、不许写"静止"。相邻两镜不要用同一种变化方式。',
    '',
    '【不许加戏：这是硬线】',
    '原文没写的人物、地点、动作、道具，一律不许出现在画面里。',
    '改戏最常见的方式不是改台词，而是"顺手"多给一个动作：',
    '原文写"她背对着整理行李"，就不要让她下梯子、走过来、关门、拎包——这些都是新情节。',
    '"变化"完全可以来自镜头运动、光影或景别，不必非让人做新动作。',
    '一个动作如果原文没有，就只能在原文写到的范围里拆解（抬手、压下、停住），不能延伸出结果。',
    '',
    '【空间：每一镜都要让人知道人在哪】',
    '写清：地点、人物在画面里的位置（左/右/前/后/靠窗/门口）、彼此距离、什么挡住了什么、视线看向哪。',
    '每场第一镜写全；同场后续镜头写"变化后的位置"，不要整段重复。',
    '例：小周坐在下铺床边，小林站在上铺梯子第三级，床板挡住她半张脸，两人相距两步。',
    '',
    '【画面：一个镜头只做一件事】',
    `写清动作的起点和终点：手从哪出发、落到哪、眼睛看哪。一个动作要在 ${maxDur} 秒内拍完。`,
    '禁止心理描写（他想 / 他感到 / 他意识到）——改成动作、物件，或者一句说出口的话。',
    '禁止堆形容词（气氛压抑、神情复杂）——写成看得见的东西（桌沿的油印、捏皱的车票）。',
    '每一镜都要有一个"看点"：观众的眼睛该落在哪（眼神变了、手指收紧、门缝里透进的光动了）。',
    fine ? [
      '',
      '【细腻：每一镜都要拍到细节，不是形容词】',
      '这一版要求写细。每镜按三层写，缺一层画面就会"平"：',
      '  前景：贴着镜头的东西——桌沿、门框、飘起的灰、另一个人的肩膀、半杯凉掉的水。有前景才有纵深。',
      '  主体：动作分解到身体部位——手指怎么用力、肩先转还是头先转、视线从哪移到哪、重心压在哪条腿。',
      '  背景：远处还在发生什么——走廊有人经过、吊扇在转、窗外的车灯扫过墙面、晾着的衣服被风吹起。',
      '材质与痕迹：木头的油光、衣服的褶皱、墙皮掉的角、手机屏的裂纹、鞋边的泥——要"旧的、用过的"。',
      '这些细节只能加在原文已经有的东西上（桌沿、门框、行李箱）。',
      '不要凭空添新道具（门牌、挂历、合影、玩偶）——多一件原文没有的东西，就算改戏。',
      '微动：呼吸带动的肩线、一次眨眼、衣料摩擦、头发被风掀起——让画面"活"，不是摆拍。',
      '画面一栏 25–50 字，写 2–3 个连续的小动作；空间一栏 15–35 字，必须交代前景遮挡物。',
      '所有细节都要能在这一镜的时长里看见，不要写镜头拍不到的东西（气味、心理、画外往事）。',
      '光线一栏必填：光源方向 + 质感（顶光发硬 / 窗光偏冷 / 台灯只照亮半张脸）+ 落在谁身上。'
    ].join('\n') : '',
    '',
    '【台词】',
    '只能用原文里有的台词，一个字都不许改、不许新编。没有台词就填空字符串。',
    '"台词"只写说出口的字：不要带"小周："这样的说话人，也不要带"（低声）"这样的括号提示——',
    '说话人和语气分别写进"空间"和"画面"。',
    '有台词的镜头：人物给正脸或 3/4 侧，别让侧脸、背影说话——口型会对不上。',
    '',
    '【转场：写"怎么变过去"，不是写"切"】',
    '每一镜结尾写下一镜怎么接，必须可执行，从这五种里选：',
    '  · 动作接：这一镜没做完的动作，下一镜接着做完',
    '  · 遮挡：人/物从镜头前划过，划过去之后已经是下一个场景',
    '  · 声音先入：下一场的声音提前进来（上课铃、手机震、雨声）',
    '  · 同轴跳切：同一方向、同一主体，景别跳一档',
    '  · 光影变化：灯灭 / 车灯扫过 / 门开，画面换一层',
    '换场必须写具体方式；同场也要写一句衔接（例："硬切，接下一镜的手部动作"）。',
    '',
    '【节奏与时长】',
    `- 单镜 ${minDur}–${maxDur} 秒，这一段大约 ${approx} 个镜头（${targetSeconds} 秒是上限，不是指标）`,
    '- 内容撑不满目标时长就按内容实际需要拆，不要为了凑时长硬加镜头；宁可少几镜，也不要空镜凑数。',
    '- 每一场的第一镜必须是定场镜头（全景或远景）',
    '- 不允许连续 3 镜同景别，不允许连续 3 镜同运镜',
    '- 每 8–10 镜安排一个锚点镜：正脸、光线清楚、只拍主角（防止越到后面越不像同一个人）',
    '- 竖屏：构图偏中近景和特写，少用大远景'.replace('- 竖屏：', vertical ? '- 竖屏：' : '- 横屏：'),
    '',
    '【输出格式】只输出一个 JSON 对象，不要解释、不要 Markdown 代码块：',
    '{',
    '  "定妆": [{"角色":"小周","外形":"20岁男，黑色短发，灰色连帽卫衣，深色运动裤"}],',
    '  "镜头": [',
    '    {"场次":"场1","时长":4,"景别":"全景","运镜":"固定",',
    '     "空间":"六人宿舍，四张上床下桌，小周坐在下铺床边，钥匙在书桌边缘",',
    '     "画面":"小周把钥匙放到桌沿，手指压着钥匙停了两秒",',
    '     "变化":"钥匙从手里落到桌面，画面重心从脸移到手",',
    '     "光线":"午后阳光从左侧窗户切进来，桌面有一道亮边",',
    '     "台词":"","音效":"钥匙碰木头的轻响",',
    '     "转场":"硬切；下一镜从同一只手抬起接"}',
    '  ]',
    '}',
    '',
    '【定妆】每个出场角色一条，写全年龄、性别、发型、服装、随身物。整部片子只写一次，',
    '后面所有镜头都靠它保持同一个人——漏一个角色，那个角色就会每镜换脸。',
    '定妆里写清性别，正文里的代词跟着用（他 / 她），不要混。',
    '',
    '【景别只能用】' + SHOT_SIZES.join(' / '),
    '【运镜只能用】' + SHOT_CAMERAS.join(' / '),
    sceneLabel
      ? `【本段属于「${sceneLabel}」，所有镜头的场次都写「${sceneLabel}」，不要重新编号】`
      : `【场次从场${fromScene}开始编号】`,
    '',
    '------ 剧本开始 ------',
    String(text || '').slice(0, 4200),
    '------ 剧本结束 ------'
  ].join('\n');
}

/* ---------------- 解析 ---------------- */

/**
 * 解析模型输出。
 * @returns {{characters:Array<{name,look}>, shots:Array}}
 */
export function parseShotScript(raw, startNo = 1) {
  const text = String(raw || '').replace(/\r/g, '');

  // 优先按对象解析（带定妆）；模型偶尔只给数组，也认
  let obj = null;
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = fenced ? fenced[1] : text;
  const objStart = body.indexOf('{');
  const objEnd = body.lastIndexOf('}');
  if (objStart >= 0 && objEnd > objStart) {
    try {
      const cleaned = body.slice(objStart, objEnd + 1)
        .replace(/,\s*([\]}])/g, '$1')
        .replace(/[“”]/g, '"')
        .replace(/[‘’]/g, "'");
      obj = JSON.parse(cleaned);
    } catch { obj = null; }
  }

  let rows = null;
  let cast = [];
  if (obj && !Array.isArray(obj)) {
    rows = obj['镜头'] || obj.shots || obj['分镜'] || obj['镜头表'] || null;
    cast = obj['定妆'] || obj.characters || [];
  }
  if (!Array.isArray(rows)) rows = extractJsonArray(body);
  if (!Array.isArray(rows)) return { characters: [], shots: [] };

  const characters = (Array.isArray(cast) ? cast : []).map(c => ({
    name: String(c['角色'] || c.name || '').trim(),
    look: String(c['外形'] || c.look || '').trim()
  })).filter(c => c.name && c.look);

  const shots = rows.map((r, i) => {
    if (!r || typeof r !== 'object') return null;
    const visual = String(r['画面'] || r.visual || '').trim();
    // 模型常把「陈默：（睁眼）到哪了？」整句塞进台词栏。
    // 说话人和括号里的语气都不是台词，留着会让配音念出来，也会让原文校验误报。
    const line = stripSpeaker(String(r['台词'] || r.line || '').trim());
    if (!visual && !line) return null;
    return {
      no: startNo + i,
      scene: String(r['场次'] || r.scene || '场1').trim() || '场1',
      dur: Math.max(1, Math.min(10, num(r['时长'] || r.dur, 4) || 4)),
      size: pickEnum(r['景别'] || r.size, SIZE_ALIAS, '中景'),
      camera: pickEnum(r['运镜'] || r.camera, CAMERA_ALIAS, '固定'),
      space: String(r['空间'] || r.space || '').trim(),
      visual,
      change: String(r['变化'] || r.change || '').trim(),
      light: String(r['光线'] || r.light || '').trim(),
      line,
      sound: String(r['音效'] || r.sound || '').trim(),
      transition: String(r['转场'] || r.transition || '').trim(),
      source: 'ai'
    };
  }).filter(Boolean);

  return { characters, shots };
}

/** 剥掉台词里的说话人前缀与括号提示：「陈默：（睁眼）到哪了？」→「到哪了？」 */
export function stripSpeaker(line) {
  let t = String(line || '').trim();
  // 说话人：2–5 个字 + 冒号（中英文都认）
  t = t.replace(/^[\u4e00-\u9fa5A-Za-z]{2,5}\s*[：:]\s*/, '');
  // 语气提示：（低声）(冷笑) 之类，出现在开头或中间都去掉
  t = t.replace(/[（(][^）)]{0,12}[）)]/g, '');
  return t.trim();
}

/**
 * 把剧本切成适合一次生成的段。
 *
 * 一次请求最多可靠地产出 10–12 个镜头（再长 JSON 会被截断或漏镜）。
 * 所以不能只按字数切：5 分钟的戏要 60 多个镜头，必须按「场 → 段」拆开，
 * 每段摊到的秒数控制在 50 秒以内。
 *
 * @returns {Array<{text:string, seconds:number, scene:string}>}
 */
export function planShotChunks(text, totalSeconds, opts = {}) {
  const maxSeconds = Number(opts.maxSecondsPerChunk) || 50;
  const maxChars = Number(opts.maxCharsPerChunk) || 2600;
  const t = String(text || '').trim();
  if (!t) return [];

  // 先按场次切开
  const scenes = [];
  let cur = [];
  let curLabel = '场1';
  for (const line of t.split(/\r?\n/)) {
    const m = line.match(/^\s*场\s*(\d+)/);
    if (m && cur.length) { scenes.push({ label: curLabel, text: cur.join('\n') }); cur = []; }
    if (m) curLabel = '场' + m[1];
    cur.push(line);
  }
  if (cur.length) scenes.push({ label: curLabel, text: cur.join('\n') });

  const totalChars = t.length || 1;
  const out = [];

  for (const sc of scenes) {
    const secs = Math.max(8, Math.round(totalSeconds * sc.text.length / totalChars));
    // 切段是为了"一次别让模型生成太长"，不是为了让镜头变多。
    // 之前按目标时长切，一段 300 字的剧本被 5 分钟的目标切成 9 段、出了 80 多个镜头，
    // 全是硬凑的。现在只有内容真的长（超过一屏）才切。
    const byChars = Math.ceil(sc.text.length / maxChars);
    const bySecs = Math.ceil(secs / maxSeconds);
    const parts = byChars >= 2 ? Math.max(byChars, bySecs) : 1;
    if (parts === 1) { out.push({ text: sc.text, seconds: secs, scene: sc.label }); continue; }

    // 同一场太长：按行均分，所有子段都标同一个场次。
    // 第二段起要补回场次头——不然模型不知道这场在哪儿，空间会写飞。
    const lines = sc.text.split(/\r?\n/);
    const head = lines[0] && /^\s*场\s*\d+/.test(lines[0]) ? lines[0] : '';
    const body = head ? lines.slice(1) : lines;
    const per = Math.ceil(body.length / parts);
    for (let i = 0; i < body.length; i += per) {
      const sub = body.slice(i, i + per).join('\n');
      const text = (head ? head + '\n' : '') + sub;
      const subSecs = Math.max(8, Math.round(secs * text.length / (sc.text.length || 1)));
      out.push({ text, seconds: subSecs, scene: sc.label });
    }
  }
  return out;
}

/** 去掉标点空白，用来核对台词是不是原文里的 */
function normalizeLine(s) {
  return String(s || '')
    .replace(/[\s，。！？、；：""''（）()《》…—·.,!?;:"'\-]/g, '')
    .trim();
}

/* ---------------- 体检 ---------------- */

/**
 * 镜头脚本体检。都是能本地判定的硬指标，不靠模型自评。
 *
 * @returns {{issues:Array, stats:Object}}
 */
export function lintShotScript(shots, opts = {}) {
  const list = Array.isArray(shots) ? shots.filter(Boolean) : [];
  const issues = [];
  const target = Number(opts.targetSeconds) || 0;
  const source = String(opts.sourceText || '');
  const add = (level, code, msg, fix, i = -1) => {
    issues.push({ level, code, msg, fix, i, no: i >= 0 && list[i] ? list[i].no : null });
  };

  if (!list.length) {
    return { issues: [{ level: 'err', code: 'empty', msg: '没有解析出镜头', fix: '检查模型是否按 JSON 输出', i: -1, no: null }], stats: { count: 0, total: 0 } };
  }

  const total = list.reduce((s, x) => s + (Number(x.dur) || 0), 0);
  const normSource = normalizeLine(source);

  list.forEach((s, i) => {
    // 1. 必须有画面内变化——这是治"画面不动"的核心
    if (!s.change || /^(无|没有|静止|不变|none)$/i.test(s.change)) {
      add('err', 'no-change', `镜 ${s.no} 没有写画面变化`, '补一种变化：人或物移动 / 镜头运动 / 光影变化 / 景别变化', i);
    }
    // 2. 空间
    if (!s.space) {
      add('warn', 'no-space', `镜 ${s.no} 没写空间位置`, '补人在画面里的位置、距离、遮挡和视线方向', i);
    }
    // 3. 时长
    if (s.dur > 8) add('warn', 'too-long', `镜 ${s.no} 有 ${s.dur} 秒，单条生成撑不住`, '拆成两镜，或压到 6 秒内', i);
    // 4. 台词必须是原文里的
    if (s.line) {
      const n = normalizeLine(s.line);
      if (n.length >= 4 && normSource && !normSource.includes(n)) {
        add('err', 'rewritten-line', `镜 ${s.no} 的台词不是原文里的：「${s.line.slice(0, 18)}」`, '台词必须一字不改；改了就重生成这一镜', i);
      }
      if (/侧脸|背影|背对/.test(s.space + s.visual)) {
        add('warn', 'lip-blocked', `镜 ${s.no} 画面里有侧脸/背影`, '说这台词的人要给正脸或 3/4 侧；如果说话的人不在这一镜，忽略这条', i);
      }
    }
    // 5. 转场
    if (!s.transition) {
      add('warn', 'no-transition', `镜 ${s.no} 没写怎么接下一镜`, '补动作接 / 遮挡 / 声音先入 / 同轴跳切 / 光影变化', i);
    }
  });

  // 6. 连续同景别 / 同运镜
  for (let i = 2; i < list.length; i++) {
    const a = list[i - 2], b = list[i - 1], c = list[i];
    if (a.size === b.size && b.size === c.size) {
      add('warn', 'same-size', `镜 ${a.no}–${c.no} 连续三镜都是${c.size}`, '中间换一档景别，观众才不会看困', i);
    }
    if (a.camera === b.camera && b.camera === c.camera && c.camera !== '固定') {
      add('warn', 'same-camera', `镜 ${a.no}–${c.no} 连续三镜都是${c.camera}`, '换一种运镜，或中间插一个固定机位', i);
    }
  }

  // 7. 每场第一镜要定场
  const seenScene = new Set();
  list.forEach((s, i) => {
    if (seenScene.has(s.scene)) return;
    seenScene.add(s.scene);
    if (!/远景|大全景|全景/.test(s.size)) {
      add('warn', 'no-establish', `${s.scene} 第一镜不是全景/远景`, '每场先用一个定场镜头让人知道在哪', i);
    }
  });

  // 8. 总时长
  if (target > 0) {
    const diff = Math.abs(total - target) / target;
    if (diff > 0.25) {
      add('warn', 'duration-off', `按内容只够 ${total} 秒，目标是 ${target} 秒`,
        total < target
          ? '要么把目标时长改小，要么补戏——硬拉长单镜会让画面变拖'
          : '镜头给多了，删掉重复的，或把目标时长调大', -1);
    }
  }

  // 9. 台词镜占比过低（一段戏全是动作，可能漏了对白）
  const withLine = list.filter(s => s.line).length;
  if (withLine === 0 && normSource.length > 80) {
    add('info', 'no-dialogue', '整段没有一句台词', '如果原文有对白，说明被吞了', -1);
  }

  return {
    issues,
    stats: {
      count: list.length,
      total,
      avg: Number((total / list.length).toFixed(1)),
      dialogue: withLine,
      scenes: seenScene.size
    }
  };
}

/**
 * 把整段剧本切成适合一次生成的块。
 * 复用分镜工坊的分块逻辑（按场次切，单块不超过 maxChars）。
 */
export function chunkShotScript(text, maxChars = 3000) {
  return chunkScript(text, maxChars);
}

/* ---------------- 对已有的逐镜脚本再润色 ----------------
 *
 * 用户要的流水线是「生成脚本 → 润色脚本 → 评分修改 → 出片」。
 * 前面那步（剧本→逐镜脚本）已经有，但产出之后只能手改，
 * 没有"让 AI 再过一遍台词和画面"这一步——这就是链路上缺的一环。
 *
 * 边界划得很死：只动 line 和 visual。
 * 一旦允许它改场次、景别、顺序，就等于把分镜重做一遍，
 * 用户前面调好的东西会被冲掉，比不改更糟。
 */

export function buildShotPolishPrompt(shots) {
  const rows = (shots || []).map(s => `${s.no}. 台词：${s.line || '（无）'}｜画面：${s.visual || '（无）'}`);
  return [
    '你是剧本医生。下面是一张逐镜脚本表，只润色「台词」和「画面」两栏。',
    '',
    '【台词】改成人在现场真的会说的话：短句、有潜台词、可以有停顿。',
    '不要解释剧情，不要写成旁白，不要为了"文学性"加形容词。',
    '【画面】改成能直接拍的：谁、在哪、做什么、什么光。',
    '删掉"仿佛 / 似乎 / 缓缓 / 一丝 / 不由得"这类词，换成具体动作。',
    '',
    '【绝对不能做】',
    '- 不改剧情走向、不加新人物、不改镜头顺序',
    '- 不改台词的意思，只改说法',
    '- 本来没有台词的镜头，line 必须是空字符串，不要硬编一句',
    '- 已经写得好的原样返回，不要为了改而改',
    '',
    '【输出】只输出一个 JSON，不要解释、不要代码块：',
    '{"镜头":[{"no":1,"line":"改后的台词或空字符串","visual":"改后的画面"}]}',
    '',
    '【原表】',
    ...rows
  ].join('\n');
}

/** 解析润色结果。返回 [{no, line, visual}]，字段缺失的不补，让调用方保留原值 */
export function parseShotPolish(raw) {
  const text = String(raw || '').replace(/\r/g, '');
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = fenced ? fenced[1] : text;
  let arr = null;
  const s = body.indexOf('{');
  const e = body.lastIndexOf('}');
  if (s >= 0 && e > s) {
    try {
      const obj = JSON.parse(body.slice(s, e + 1).replace(/,\s*([\]}])/g, '$1').replace(/[“”]/g, '"'));
      arr = obj['镜头'] || obj.shots || null;
    } catch { arr = null; }
  }
  if (!Array.isArray(arr)) arr = extractJsonArray(body);
  if (!Array.isArray(arr)) return [];
  return arr.map(x => {
    if (!x || typeof x !== 'object') return null;
    const no = Number(x.no || x['镜号'] || x['序号']);
    if (!Number.isFinite(no)) return null;
    const out = { no };
    if (x.line != null || x['台词'] != null) out.line = String(x.line != null ? x.line : x['台词']).trim();
    if (x.visual != null || x['画面'] != null) out.visual = String(x.visual != null ? x.visual : x['画面']).trim();
    return out;
  }).filter(Boolean);
}
