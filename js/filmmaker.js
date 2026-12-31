/**
 * 成片链路：剧本 → 读懂 → 分镜 → 首帧 → 视频 → 合成。
 *
 * 这里只放纯逻辑（提示词、解析、校验、字幕），不碰 DOM，方便单测。
 *
 * 两条硬规矩，写在所有提示词里，也在这里做校验：
 *   1. 台词一个字都不许改——改了配音、字幕、口型全对不上；
 *   2. 只拍原文写的事——AI 很爱"顺手加戏"，加出来的情节原文里没有，
 *      观众看着爽，但那就不是这个剧本了。
 */
import { AI_STYLES, AI_MODELS, cameraText } from './aishot.js';
import { directorStyleById } from './director-styles.js';
import { matchChengshi, chengshiFirstframeLine, chengshiFits, CHENGSHI_INJECT_KEYFRAME } from './chengshi.js';

/* ---------------- 片子类型 ---------------- */

export const FILM_KINDS = [
  { id: 'duanju', name: '竖屏短剧', vertical: true, minutes: 3, note: '9:16，一集 2–3 分钟，前 3 秒必须抓人' },
  { id: 'weidianying', name: '横屏微电影', vertical: false, minutes: 5, note: '16:9，5 分钟左右，讲究氛围和留白' },
  { id: 'qinggan', name: '情感短片', vertical: false, minutes: 3, note: '16:9，靠情绪推进，镜头可以更慢' },
  { id: 'xuanchuan', name: '宣传片', vertical: false, minutes: 1, note: '16:9，节奏快，信息密度高' }
];

export function kindById(id) {
  return FILM_KINDS.find(k => k.id === id) || FILM_KINDS[1];
}

/* ---------------- 能直接出片的模型 ----------------
 * 只有智谱这条链是我们自己能调通的（同一个 Key，无需再注册）。
 * 全部在本机跑：只出定帧图，动的部分靠运镜 / 转场 / 字幕在浏览器里算。
 * 这里没有"视频模型"，也没有任何按量计费的东西——这个软件从头到尾不收钱，
 * 用户抱怨的"每次都要钱"就是把 CogVideoX 那几个付费档挂在这里造成的，已经删掉。
 */
export const VIDEO_ENGINES = [
  {
    id: 'animatic', name: '动态漫（免费）', direct: true, local: true,
    family: 'animatic', model: '', maxPrompt: 0, seconds: 0,
    note: '只用免费出图，靠运镜 / 转场 / 字幕让画面动起来。看得清、读得懂、一分钱不花'
  },
  {
    id: 'comic', name: '动态漫画（免费）', direct: true, local: true,
    family: 'animatic', model: '', maxPrompt: 0, seconds: 0,
    note: '同一套引擎，推拉幅度更大、换场更利落，适合日漫 / 黑白 / 水彩'
  }
];

export function engineById(id) {
  return VIDEO_ENGINES.find(e => e.id === id) || VIDEO_ENGINES[0];
}

/* ---------------- 第 0 步：读懂剧本 ---------------- */

export function buildAnalyzePrompt({ text, kind = 'weidianying', minutes = 5 }) {
  const k = kindById(kind);
  return [
    '【任务】读懂下面这个剧本，只做"提取"，不许改编、不许补写原文没有的情节。',
    `目标成片：${k.name}，约 ${minutes} 分钟。`,
    '',
    '【要提取的东西】',
    '1. 一句话故事（谁想要什么、什么挡着他）——必须来自原文。',
    '2. 类型与基调、时代与地域、整体色调。',
    '3. 场次表：每场的地点、时间（日/夜/黄昏）、这一场发生了什么、情绪从哪到哪。',
    '4. 人物：姓名、身份，以及**能照着画出这个人的定妆卡**——分六项写：',
    '   年龄性别 / 发型发色 / 脸型五官 / 体型 / 服装 / 标志物。',
    '   · 原文写了的，照原文写，一个字都不许改；',
    '   · 原文没写的，按身份、年代、职业补一个合理的具体值（不许写"未指定""普通""一般"）；',
    '   · 每项 6–24 字，必须是"能画出来"的东西，不要写"气质阴郁"这种看不见的词。',
    '   · 眼睛一定要写颜色——实测不写，同一张卡出的两镜能给棕色和绿色两种眼睛。',
    '5. 专业术语：普通观众可能看不懂的词（行业黑话、器械名、职务、年代物、地方习俗）。',
    '   只列真会影响画面的词，最多 6 个；常见词不要列。',
    '',
    '【输出格式】只输出一个 JSON 对象，不要解释、不要 Markdown 代码块：',
    '{',
    '  "logline": "一句话故事",',
    '  "genre": "都市 / 校园 / 悬疑 / 年代…",',
    '  "tone": "克制、温暖、冷峻…",',
    '  "world": "年代、地域、社会氛围",',
    '  "palette": "整体色调与光线倾向",',
    '  "scenes": [{"no":1,"label":"场1","where":"男生宿舍","when":"午后","what":"小周把钥匙交给小林，两人告别","emotion":"压抑的不舍"}],',
    '  "characters": [{"name":"小周","role":"主角","age":"20 岁左右，男","hair":"黑色短碎发，额前碎刘海","face":"偏瘦方圆脸，单眼皮","body":"瘦高，肩窄","outfit":"灰色连帽卫衣，深色工装裤","prop":"手里总捏着一把黄铜钥匙"}],',
    '  "terms": [{"term":"催场","why":"观众可能不知道是什么"}]',
    '}',
    '',
    '------ 剧本开始 ------',
    String(text || '').slice(0, 6000),
    '------ 剧本结束 ------'
  ].join('\n');
}

export function parseAnalyze(raw) {
  const obj = pickObject(raw);
  if (!obj) return null;
  const str = v => String(v == null ? '' : v).trim();
  const scenes = Array.isArray(obj.scenes) ? obj.scenes.map((s, i) => ({
    no: Number(s.no) || i + 1,
    label: str(s.label) || ('场' + (Number(s.no) || i + 1)),
    where: str(s.where),
    when: str(s.when),
    what: str(s.what),
    emotion: str(s.emotion)
  })).filter(s => s.where || s.what) : [];
  const characters = Array.isArray(obj.characters) ? obj.characters.map(c => {
    const out = { name: str(c.name), role: str(c.role) };
    for (const f of CAST_SPECS) out[f.key] = str(c[f.key]);
    // 有结构化字段就以字段为准（顺序固定，出图更稳）；只有一段 look 的旧格式原样保留
    const anchor = castAnchor(out);
    out.look = anchor || str(c.look);
    return out;
  }).filter(c => c.name) : [];
  const terms = Array.isArray(obj.terms) ? obj.terms.map(t => ({
    term: str(t.term),
    why: str(t.why),
    meaning: '',
    visual: '',
    source: ''
  })).filter(t => t.term) : [];
  return {
    logline: str(obj.logline),
    genre: str(obj.genre),
    tone: str(obj.tone),
    world: str(obj.world),
    palette: str(obj.palette),
    scenes, characters, terms
  };
}

/* ---------------- 第 0.5 步：查专业术语 ---------------- */

export function buildTermPrompt(terms, hits) {
  const rows = terms.map((t, i) => {
    const snippets = (hits[t.term] || []).map(h => `· ${h.title}：${h.snippet}`).join('\n');
    return `【词 ${i + 1}】${t.term}\n为什么要查：${t.why || '可能看不懂'}\n搜索到的资料：\n${snippets || '（没搜到，按你的知识解释）'}`;
  }).join('\n\n');

  return [
    '【任务】下面这些词出现在一个剧本里，要拍成 AI 短剧。',
    '请把它们解释成"拍片子时该怎么理解"——不是词典释义，而是：这个词在现场指的是什么、',
    '镜头里会看到什么、AI 生成画面时应该画成什么样。',
    '如果搜索资料和你的理解冲突，以资料为准；资料没提到就按常识，但不要编造具体数字。',
    '',
    rows,
    '',
    '【输出格式】只输出 JSON 数组，不要解释：',
    '[{"term":"催场","meaning":"一句话说清是什么","visual":"拍成画面时该出现什么（≤30字，不写抽象概念）"}]'
  ].join('\n');
}

export function parseTermResult(raw, terms) {
  const arr = pickArray(raw);
  if (!arr) return terms;
  const map = new Map();
  for (const x of arr) {
    const k = String(x.term || '').trim();
    if (k) map.set(k, x);
  }
  return terms.map(t => {
    const hit = map.get(t.term);
    if (!hit) return t;
    return { ...t, meaning: String(hit.meaning || '').trim(), visual: String(hit.visual || '').trim() };
  });
}

/* ---------------- 全片设定（喂给分镜的上下文） ---------------- */

export function briefToExtra(brief, opts = {}) {
  if (!brief) return '';
  const k = kindById(opts.kind || 'weidianying');
  const style = filmStyleById(opts.style || 'cel');
  const lines = [];
  lines.push(`- 片子类型：${k.name}（${k.vertical ? '竖屏 9:16' : '横屏 16:9'}），约 ${opts.minutes || k.minutes} 分钟`);
  if (brief.genre) lines.push(`- 类型与基调：${brief.genre}${brief.tone ? ' · ' + brief.tone : ''}`);
  if (brief.world) lines.push(`- 时代与地域：${brief.world}`);
  if (brief.palette) lines.push(`- 色调：${brief.palette}`);
  lines.push(`- 画面风格：${style.block}`);
  if (brief.logline) lines.push(`- 一句话故事（不要偏离）：${brief.logline}`);
  if (brief.characters.length) {
    lines.push('- 人物卡（外形必须逐字沿用，不许换脸、不许换衣服）：');
    for (const c of brief.characters) {
      lines.push(`  · ${c.name}${c.role ? '（' + c.role + '）' : ''}：${c.look || '未指定'}`);
    }
  }
  if (brief.scenes.length) {
    lines.push('- 场次表（不要新增场次、不要合并掉）:');
    for (const s of brief.scenes) {
      lines.push(`  · ${s.label}｜${s.where || '未指定'}｜${s.when || '未指定'}｜${s.what || ''}｜情绪：${s.emotion || ''}`);
    }
  }
  const known = (brief.terms || []).filter(t => t.meaning);
  if (known.length) {
    lines.push('- 术语理解（写画面时按这个理解，不要想当然）：');
    for (const t of known) lines.push(`  · ${t.term}：${t.meaning}${t.visual ? '｜画面：' + t.visual : ''}`);
  }
  lines.push('- 保真要求：只拍原文写出来的动作和台词。不许新增人物、地点、情节、心理独白；');
  lines.push('  不许把叙述改成台词，也不许把台词改成叙述。原文没有的"戏剧化处理"一律不要。');
  return lines.join('\n');
}

/* ---------------- 第 2 步：每一镜的视频提示词 ---------------- */

const MAX_ZHIPU = 500;

/** 取定妆的前几段，太长的定妆会挤掉动作 */
export function shortLook(look, limit = 26) {
  const s = String(look || '').replace(/\s+/g, '').trim();
  if (!s) return '';
  const parts = s.split(/[，,；;。]/).filter(Boolean).slice(0, 3).join('，');
  return parts.length > limit ? parts.slice(0, limit) : parts;
}

function trimSentence(s, max) {
  const t = String(s || '').replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  const p = Math.max(cut.lastIndexOf('。'), cut.lastIndexOf('，'));
  return p > max * 0.6 ? cut.slice(0, p) : cut;
}

/* ---------------- 人物定妆卡 ----------------
 *
 * 用户的原话：「人物卡描述不够具体，生成的视频不行」。
 *
 * 根因不在出图模型，在我们自己这一侧，两处叠加：
 *   1. 读剧本的提示词写着「原文没写的写"未指定"」，模型就真的交一个「20 岁男」回来；
 *   2. 写提示词时又用 shortLook 截前 3 小句、最多 26/40 个字。
 *
 * 一张只有「20 岁男」的卡，等于没有卡——出图模型每一镜都得自己编一张脸，
 * 于是同一场戏里两镜像两个人；图不对，后面图生视频自然也救不回来。
 *
 * 所以这里把人物卡拆成 6 个「能照着画」的维度，出图时按固定顺序拼成定妆锚点。
 * 固定顺序很重要：同一串词在每一镜里位置一致，模型才不会把「灰卫衣」理解成别人。
 */
export const CAST_SPECS = [
  { key: 'age', label: '年龄性别', ph: '例：20 岁左右，男', hint: '写年龄段和性别，不要只写"青年"' },
  { key: 'hair', label: '发型发色', ph: '例：黑色短碎发，额前有碎刘海', hint: '长度 + 颜色 + 形状，三样都要' },
  { key: 'face', label: '脸型五官', ph: '例：偏瘦方圆脸，单眼皮，深棕色眼睛', hint: '脸型 + 眼睛形状 + 眼睛颜色 + 一处特征' },
  { key: 'body', label: '体型', ph: '例：瘦高，肩窄，站着含胸', hint: '高矮胖瘦 + 一个体态' },
  { key: 'outfit', label: '服装', ph: '例：灰白厚棉连帽卫衣，深灰工装裤', hint: '上下装 + 颜色 + 材质' },
  { key: 'prop', label: '标志物', ph: '例：脖子上挂一根银色钥匙绳', hint: '一件一直在身上的东西，最防换脸' }
];

const VAGUE_ONLY = /^(未指定|不详|未知|无|没有|普通|一般|正常|随意|随便|同上|普通衣着|普通长相|路人)$/;

/** 这一格算不算"写具体了"。宁严勿宽：肯放过一个"普通"，用户就会多十张不一样的脸 */
export function isConcrete(v) {
  const s = String(v || '').replace(/[\s，,。.；;、]/g, '');
  if (s.length < 3) return false;
  if (VAGUE_ONLY.test(s)) return false;
  // 「未指定」「不详」开头的也一律算空——模型很爱写「未指定，按身份猜」
  return !/^(未指定|不详|未知|看不出来)/.test(s);
}

/** 这张卡具体到能照着画出同一个人了吗 */
export function castDetail(c) {
  const ch = c || {};
  const filled = [];
  const missing = [];
  for (const f of CAST_SPECS) (isConcrete(ch[f.key]) ? filled : missing).push(f.key);
  const hasLegacy = isConcrete(ch.look);
  return {
    filled,
    missing,
    score: filled.length,
    total: CAST_SPECS.length,
    // 4 项及格：年龄、发型、服装齐了，脸大致能锁住
    ok: filled.length >= 4,
    legacyOnly: filled.length === 0 && hasLegacy
  };
}

/**
 * 定妆锚点：固定顺序（年龄 → 发型 → 脸 → 体型 → 服装 → 标志物）。
 * 老数据只有一段 look 时退回 shortLook，至少不让它比原来更差。
 */
export function castAnchor(c) {
  const ch = c || {};
  const parts = [];
  for (const f of CAST_SPECS) {
    const v = String(ch[f.key] || '').trim();
    if (isConcrete(v)) parts.push(v.replace(/[。.]$/, ''));
  }
  if (!parts.length) return shortLook(ch.look, 48);
  return trimSentence(parts.join('，'), 96);
}

/** 提示词里的一行：名字（定位）：锚点 */
export function castLabel(c, limit = 96) {
  const ch = c || {};
  const anchor = castAnchor(ch) || '外形未指定';
  const line = `${ch.name || '人物'}${ch.role ? '（' + ch.role + '）' : ''}：${anchor}`;
  return line.length > limit ? line.slice(0, limit) : line;
}

/**
 * 这一镜里到底有谁。
 *
 * 以前是把全片前 3 个人物的定妆一股脑塞进每一镜的提示词——
 * 只有一个人出场的镜头也被要求"画三个人"，模型就开始瞎加路人、或者把两张脸混成一张。
 * 现在只认名字出现在这一镜描述里的；单人片没提名也一定是他。
 */
export function presentCast(shot, cast) {
  const list = (Array.isArray(cast) ? cast : []).filter(c => c && c.name);
  if (!list.length) return [];
  const hay = [shot && shot.space, shot && shot.visual, shot && shot.change, shot && shot.size]
    .filter(Boolean).join(' ');
  const hit = list.filter(c => hay.includes(c.name));
  if (hit.length) return hit.slice(0, 3);
  return list.length === 1 ? list : [];
}

/* ---------------- 让 AI 把卡补全 ---------------- */

/**
 * 补全人物卡。允许它按身份/年代"合理补充"——但必须具体到能照着画，
 * 而且原文写了的一律不许改（原文说灰卫衣，就不能变成红夹克）。
 */
export function buildCastPrompt({ characters, text, style, world } = {}) {
  const list = (Array.isArray(characters) ? characters : []).filter(c => c && c.name);
  const known = list.map(c => {
    const have = CAST_SPECS
      .filter(f => isConcrete(c[f.key]))
      .map(f => `${f.label}=${c[f.key]}`)
      .join('；');
    return `· ${c.name}${c.role ? '（' + c.role + '）' : ''}｜已有的设定：${have || (c.look ? '只有一句：' + c.look : '（几乎空白）')}`;
  }).join('\n');

  return [
    '【任务】把下面这些人物卡补全成"能照着画出同一个人"的定妆卡。只补外形，不改剧情。',
    '',
    '【每一格都要写成具体的画面】',
    '· 年龄性别：年龄段 + 性别（例：20 岁左右，男）',
    '· 发型发色：长度 + 颜色 + 形状（例：齐耳短发，黑色，发尾有点翘）',
    '· 脸型五官：脸型 + 眼睛形状 + **眼睛颜色** + 一处辨识特征（例：偏瘦方圆脸，单眼皮，深棕色眼睛，左眉尾一道浅疤）',
    '· 体型：高矮胖瘦 + 一个体态（例：瘦高，肩窄，站着含胸）',
    '· 服装：上装 + 下装 + 鞋，都要颜色和材质（例：灰白厚棉连帽卫衣，深灰工装裤，白帆布鞋）',
    '· 标志物：一件一直带在身上的东西（例：脖子上挂一根银色钥匙绳）',
    '',
    '【硬规矩】',
    '1. 不许出现「未指定 / 不详 / 普通 / 一般 / 青年 / 路人」这类空话，每一格都必须能被画出来。',
    '2. 原文已经写明的外形**一个字都不许改**（原文写灰色卫衣，就不许变成红夹克）。',
    '3. 原文没写的，按身份、年代、职业补一个合理的，不要编超自然的设定。',
    '4. 同一部片里的两个人不能长得像：发型、服装、体型至少有三处明显不同。',
    '5. 每格 6–24 个字，多了会挤掉后面的动作描述。',
    '',
    `【全片设定】画风：${style || '日式赛璐璐'}；时代与地域：${world || '未指定'}`,
    '【现有的人物卡】',
    known || '（没有人物）',
    '',
    '【剧本片段（用来找外形线索，别改写剧情）】',
    String(text || '').slice(0, 3000),
    '',
    '【输出】只输出一个 JSON，不要解释、不要代码块：',
    '{"characters":[{"name":"小林","age":"20 岁左右，男","hair":"黑色短碎发，额前碎刘海","face":"偏瘦方圆脸，单眼皮，眉毛偏浓","body":"瘦高，肩窄","outfit":"灰白厚棉连帽卫衣，深灰工装裤，白帆布鞋","prop":"脖子上挂一根银色钥匙绳"}]}'
  ].join('\n');
}

/** 把补全结果并回人物卡：按名字匹配，只覆盖有值的格子 */
export function parseCastFill(raw, characters) {
  const obj = pickObject(raw);
  const arr = (obj && Array.isArray(obj.characters)) ? obj.characters : pickArray(raw);
  if (!Array.isArray(arr) || !arr.length) return null;
  const list = Array.isArray(characters) ? characters : [];
  let changed = 0;
  const next = list.map(c => {
    const hit = arr.find(x => x && String(x.name || '').trim() === c.name);
    if (!hit) return c;
    const out = { ...c };
    let touched = 0;
    for (const f of CAST_SPECS) {
      const v = String(hit[f.key] != null ? hit[f.key] : (hit[f.label] || '')).trim();
      if (isConcrete(v)) { out[f.key] = v; if (out[f.key] !== c[f.key]) { changed++; touched++; } }
    }
    // 六项一动，look 必须重算。留旧值的话，别处读到的还是「20 岁男」——
    // 界面看着补全了，出图还是那张空卡（这个坑测试当场抓到过）。
    if (touched) out.look = castAnchor(out) || out.look;
    return out;
  });
  return changed ? next : null;
}

/** 定妆照：先花一张图确认"这张卡长得对不对"，再一口气出 20 镜 */
export function buildCastSheetPrompt(c, opts = {}) {
  const style = filmStyleById(opts.style || 'cel');
  const dim = opts.look === '3d' ? '3d' : '2d';
  const anchor = castAnchor(c) || '外形按名字自行判断';
  return [
    `${lookRule(dim)}。一张人物定妆照，${c && c.name ? c.name + '，' : ''}${anchor}`,
    `画风：${style.block}`,
    '构图：正面，半身到膝上，站姿自然，中性表情，双手自然下垂',
    '背景：浅灰纯色背景，均匀柔光，没有环境道具',
    '要求：五官清楚、服装细节清楚，全身配色一眼可辨，不要文字、不要分镜格、不要多人'
  ].join('\n');
}

/**
 * 给某一镜写视频模型能读的提示词。
 *
 * 关键取舍：
 *   · 台词绝不进提示词——视频模型不会说话，写进去只会让它做口型、或者在画面里生成文字；
 *   · 主体只写"简称 + 本镜变化"，外形交给首帧图锁（重复描述会抢走动作的注意力）；
 *   · 必须有一个强动词、一个镜头运动、一个光线或环境的动态，否则出来就是会呼吸的照片。
 */
/** 取第一小句，用来把长长的空间描述压短（环境只做背景交代，别抢主体） */
function firstClause(text, limit) {
  const t = String(text || '').trim();
  if (t.length <= limit) return t;
  const cut = t.slice(0, limit);
  const p = Math.max(cut.lastIndexOf('，'), cut.lastIndexOf('。'), cut.lastIndexOf('；'));
  return p > limit * 0.4 ? cut.slice(0, p) : cut;
}

/** 首帧图：图生视频比文生视频听话得多，人物也不容易变形 */
/**
 * 画面维度：2D 平面 / 3D 立体。
 *
 * 用户反馈"画面一直是 3D"的根因不在模型，在提示词：
 * "电影感 / 剧照 / 写实"这些词会把出图模型直接推向三维渲染。
 * 所以 2D 必须写成硬约束，而且开头结尾各压一次——只说一遍它记不住。
 */
export const LOOKS = [
  { id: '2d', name: '2D 平面', note: '二维绘制、扁平上色，明确排除三维渲染' },
  { id: '3d', name: '3D 立体', note: '三维渲染、体积与材质感' }
];

export function lookById(id) {
  return LOOKS.find(x => x.id === id) || LOOKS[0];
}

function lookRule(look) {
  // 中文之外再写一遍英文：出图模型对 "flat 2D / no 3D render" 这种短标签更敏感，
  // 只写中文"二维"经常被理解成"二维构图的三维渲染"。
  return look === '3d'
    ? '三维渲染，立体体积感，真实材质与景深，允许体积光和次表面散射（3D render, volumetric light, real material）'
    : '二维动画截帧，赛璐璐平涂，干净勾线，扁平色块，手绘背景（2D anime screencap, cel shading, flat colors, clean line art, hand-painted background）';
}

export function buildKeyframePrompt(shot, opts = {}) {
  const style = filmStyleById(opts.style || 'cel');
  const brief = opts.brief || {};
  const cast = Array.isArray(opts.cast) ? opts.cast : [];
  // 只写这一镜真的出场的人。全塞进去会让模型给空镜加路人、给单人镜混脸
  const here = presentCast(shot, cast);
  const lead = here[0] || null;
  const anchor = lead ? castAnchor(lead) : '';
  const others = here.slice(1).map(c => castLabel(c, 80)).join('；');
  const dim = opts.look === '3d' ? '3d' : '2d';

  // 每种画法给一个明确的"锚点"。不写这句话，模型很容易在
  // "照片"和"插画"之间飘，出来就是用户说的"特别抽象"。
  const draw = style.draw || 'photo';
  const ANCHOR = {
    // 这几句是"出片质量"的关键：只写"动画风格"会得到一张灰扑扑的草图，
    // 写上"新海诚式美术 / 通透窗光 / 浮尘 / 色彩饱和"才会出真正的动画电影画面。
    anime: '一张日式动画电影画面，新海诚式美术，高细节手绘背景，通透的窗光与光晕，色彩饱和明亮，空气中有浮尘，电影感构图',
    ink: '一张水墨动画电影画面，宣纸纤维肌理，墨色浓淡分明，淡彩点染，大面积留白，雾气在画面里流动',
    comic: '一页黑白漫画分镜，墨线有力，网点分明，强对比，画面有速度线',
    water: '一张水彩绘本插画，透明水色层层晕染，纸纹可见，光线柔和通透',
    clay: '一张黏土定格动画剧照，手工捏塑质感，微缩布景，柔和棚拍光，材质细节丰富',
    pixel: '一张像素艺术画面，16 位色，硬边像素，色阶明确，复古游戏氛围',
    // 2D 下的"写实风格"不是照片，而是写实画法的插画——不这么换，选"写实"必然出 3D
    photo2d: '一张写实画法的二维分镜插画，色块概括，光线关系明确，笔触可见',
    photo: '一张电影剧照，真实照片质感，浅景深，胶片颗粒，皮肤和衣料有真实纹理'
  };
  const anchorKey = draw === 'photo' && dim === '2d' ? 'photo2d' : draw;

  // 同一场里的人物外观和空间要沿用上一镜的写法，这是"连贯"最省事也最有效的一招：
  // 与其让模型自己猜，不如把上一镜的描述原样递过去。
  const prev = opts.prev && String(opts.prev.scene || '') === String(shot.scene || '') ? opts.prev : null;
  const prevLine = prev
    ? `承接上一镜：${firstClause(String(prev.visual || ''), 40)}；同一空间、同一光线方向、同一套服装，人物朝向与视线保持连续`
    : '';

  // 导演视觉风格：选了就把六维风格块补一行（手法类型，视觉特征不受版权保护）；
  // 没选（'none'）就不加，维持通用电影感口径。
  const dir = directorStyleById(opts.directorStyle || '');
  const dirLine = dir
    ? `导演视觉手法（全片恒定）：参考${dir.name.replace(/式.*$/, '式视觉')}——${dir.promptBlock}`
    : '';

  // 闽台程式：记录这一镜命中了哪个程式。是否把定格描述写进提示词由开关决定，目前默认不写——
  // 两轮对照实验都没有发现写了之后身体姿态会变化（见 js/chengshi.js 里的说明）。
  // 特写镜头一律不写：画面里只有脸，身体动作无处呈现，界面会提示把景别放宽。
  const chengshiHit = opts.noChengshi ? null : matchChengshi(shot);
  const inject = !opts.noChengshi && (opts.chengshiInject === undefined ? CHENGSHI_INJECT_KEYFRAME : !!opts.chengshiInject);
  const chengshiLine = chengshiHit && inject && chengshiFits(shot.size).ok ? chengshiFirstframeLine(chengshiHit) : '';

  // 顺序很重要：先定人，再定景——但景别和构图必须紧跟在人物后面。
  // 实测把六项定妆放第一条之后，构图被挤到第七行，模型就开始给特写：
  // 人物描述太长时它会"只顾长相不管机位"。所以第 2 条就压构图和这一镜的动作。
  //
  // 定妆锚点开头结尾各一次：出图模型对开头权重最高，长提示词读到后面又会"忘"。
  return [
    lead ? `画面主体：${lead.name}，${anchor || '外形与全片一致'}` : '',
    `构图与动作：${opts.vertical ? '竖屏 9:16' : '横屏 16:9'}，${shot.size || '中景'}；这一镜开始时的画面（静止的一瞬间）：${String(opts.firstFrame || shot.visual || '').replace(/[。.]$/, '')}`,
    chengshiLine,
    lead ? `上面那段人物描述只管长相和穿着，姿势、景别、机位一律按「构图与动作」这一条画；本片所有镜头里的${lead.name}都是同一个人（同样的发型发色、脸型五官、服装和随身物），不许换脸、不许换衣服、不许换年龄` : '',
    lead ? '' : (cast.length ? `本片人物定妆（不要画进本镜，除非本镜描述里出现）：${cast.slice(0, 3).map(c => castLabel(c, 60)).join('；')}` : ''),
    `${lookRule(dim)}。${ANCHOR[anchorKey] || ANCHOR.photo}，${style.block}，比例自然，主体清楚、构图稳定，不要拼贴、不要多重曝光，不要任何文字和字幕`,
    `维度硬约束：${lookRule(dim)}`,
    others ? `同镜其他人物（各有各的脸，不许和${lead ? lead.name : '主角'}混成一个人）：${others}` : '',
    `空间：${String(shot.space || '').replace(/[。.]$/, '')}`,
    String(shot.light || '') ? `光线：${String(shot.light).replace(/[。.]$/, '')}` : '',
    brief.world ? `时代与地域：${brief.world}` : '',
    prevLine,
    dirLine,
    lead ? `再次确认：画面里${lead.name}的定妆是「${anchor || '和全片一致'}」，和其他镜头是同一个人` : ''
  ].filter(Boolean).join('\n');
}

/* ---------------- 接片判断 ---------------- */

const SIZE_RANK = { 远景: 0, 大全景: 1, 全景: 2, 中景: 3, 中近景: 4, 近景: 5, 特写: 6, 大特写: 7 };

/**
 * 什么时候值得接片：同一场 + 景别跨度不超过两档。
 * 从全景直接切特写也接的话，模型得凭空"放大"一张宽画面，出来反而更糊——
 * 这种情况宁可重新出一张首帧。
 */
export function shouldChainShots(prev, next) {
  if (!prev || !next) return false;
  if (String(prev.scene || '') !== String(next.scene || '')) return false;
  const a = SIZE_RANK[prev.size];
  const b = SIZE_RANK[next.size];
  if (a == null || b == null) return true;
  return Math.abs(a - b) <= 2;
}

/* ---------------- 第 3 步：保真校验 ---------------- */

function normalizeLine(s) {
  return String(s || '')
    .replace(/[\s，。！？、；：""''（）()《》…—·.,!?;:"'\-]/g, '')
    .trim();
}

/** 从剧本里抠出台词：`小周：xxx` 和引号里的句子 */
export function extractLines(source) {
  const out = [];
  const seen = new Set();
  const push = s => {
    const t = String(s || '').trim();
    const n = normalizeLine(t);
    if (n.length < 2 || seen.has(n)) return;
    seen.add(n);
    out.push({ text: t, norm: n });
  };
  for (const line of String(source || '').split(/\r?\n/)) {
    const m = line.match(/^\s*([\u4e00-\u9fa5A-Za-z]{1,6})\s*[：:]\s*(.+)$/);
    if (m && !/^场\s*\d/.test(m[1])) { push(m[2]); continue; }
    const q = line.match(/[「“"]([^」”"]{2,60})[」”"]/g);
    if (q) for (const s of q) push(s.slice(1, -1));
  }
  return out;
}

/**
 * 保真体检：台词有没有被改、有没有漏、场次有没有少、人有没有凭空多出来。
 * 这些都是能本地判定的，不花模型额度。
 */
export function lintFidelity(shots, source, brief) {
  const list = Array.isArray(shots) ? shots.filter(Boolean) : [];
  const issues = [];
  const add = (level, msg, fix) => issues.push({ level, msg, fix });
  const normSource = normalizeLine(source);

  // 1. 台词必须一字不差地来自原文
  let changed = 0;
  for (const s of list) {
    if (!s.line) continue;
    const n = normalizeLine(s.line);
    if (!normSource.includes(n)) {
      changed++;
      add('err', `镜 ${s.no} 的台词原文里没有：「${s.line.slice(0, 20)}」`, '台词必须一字不改，改了就重生成这一镜');
    }
  }

  // 2. 原文里的台词不能漏（漏了就是删戏）
  const lines = extractLines(source);
  const shotLines = list.map(s => normalizeLine(s.line)).filter(Boolean);
  const missed = lines.filter(l => !shotLines.some(s => s.includes(l.norm) || l.norm.includes(s)));
  if (missed.length) {
    add('warn', `原文有 ${missed.length} 句台词没进分镜：` +
      missed.slice(0, 3).map(m => '「' + m.text.slice(0, 16) + '」').join('、'),
      '补进对应场次的镜头里；确实要删戏的话，确认是你自己的意思');
  }

  // 3. 场次覆盖
  const sceneKeys = new Set(list.map(s => String(s.scene || '')));
  if (brief && brief.scenes && brief.scenes.length) {
    const missing = brief.scenes.filter(sc =>
      ![...sceneKeys].some(k => k.includes(String(sc.no)) || k.includes(sc.label)));
    if (missing.length) {
      add('warn', `场次表里有 ${missing.length} 场没拆出镜头：` + missing.map(m => m.label).join('、'),
        '长剧本会分段生成，确认这几场是不是被漏掉了');
    }
  }

  // 4. 人物覆盖：定了妆的人一次都没出现，多半是漏了
  if (brief && brief.characters) {
    for (const c of brief.characters) {
      const hit = list.some(s => (String(s.space || '') + String(s.visual || '')).includes(c.name));
      if (!hit) add('warn', `人物卡里的「${c.name}」一个镜头都没出现`, '确认是不是漏了这个角色');
    }
  }

  // 5. 没有台词却有大量对白式引号：可能是模型把台词写进了画面
  for (const s of list) {
    if (!s.line && /["「“].{4,}["」”]/.test(String(s.visual || ''))) {
      add('warn', `镜 ${s.no} 的画面里出现引号台词，但台词栏是空的`, '台词要单独放进台词栏，不然字幕会漏');
    }
  }

  const withLine = list.filter(s => s.line).length;
  return {
    issues,
    stats: {
      shots: list.length,
      withLine,
      sourceLines: lines.length,
      changed,
      missed: missed.length
    }
  };
}

/* ---------------- 第 3.5 步：原意复核（用模型再看一遍） ---------------- */

/**
 * 本地规则只能查"台词还在不在"，查不出"加戏"。
 * 这一步把原剧本和镜头表并排给模型看，专门挑偏离原文的地方。
 */
export function buildFidelityReviewPrompt(shots, source) {
  const list = (Array.isArray(shots) ? shots : []).filter(Boolean);
  return [
    '【任务】你是剧本统筹，负责"保真"。下面是原剧本，和从它拆出来的镜头脚本。',
    '只找偏离原文的地方，四类：',
    '  ① 原文没有的人物、地点、关键道具；',
    '  ② 原文没有的情节或动作——也就是加戏；',
    '  ③ 台词被改字、被合并、被挪到别人嘴里；',
    '  ④ 原文里的关键动作、转折、伏笔被漏掉。',
    '不要评价画面好不好看、运镜对不对、节奏快不快——那不是你的活。',
    '拿不准的不要报，宁可少报也不要冤枉。',
    '',
    '【输出】只输出 JSON，不要解释：',
    '{"issues":[{"no":镜号,"kind":"加戏/改台词/漏戏/换人","detail":"一句话说清哪里不对"}]}',
    '没有问题就输出 {"issues":[]}',
    '',
    '------ 原剧本 ------',
    String(source || '').slice(0, 3000),
    '------ 镜头脚本 ------',
    list.map(s => `镜${s.no}｜${s.scene || ''}｜${s.space || ''}｜${s.visual || ''}｜${s.line ? '台词：' + s.line : '无台词'}`)
      .join('\n').slice(0, 4500)
  ].join('\n');
}

export function parseFidelityReview(raw) {
  const obj = pickObject(raw);
  if (!obj || !Array.isArray(obj.issues)) return [];
  return obj.issues.map(x => ({
    no: Number(x.no) || 0,
    kind: String(x.kind || '').trim() || '偏离',
    detail: String(x.detail || '').trim()
  })).filter(x => x.detail);
}

/* ---------------- 第 4 步：字幕与时间轴 ---------------- */

/**
 * 生成 SRT。有真实片段时长就按片段算，没有就按镜号估。
 * @param {Array} shots
 * @param {number} fps 只影响毫秒取整，留着当参数免得以后改不动
 */
export function buildSrt(shots, opts = {}) {
  const list = (Array.isArray(shots) ? shots : []).filter(s => s && s.line);
  const pad = (n, w = 2) => String(n).padStart(w, '0');
  const stamp = ms => {
    const h = Math.floor(ms / 3600000);
    const m = Math.floor(ms / 60000) % 60;
    const s = Math.floor(ms / 1000) % 60;
    const r = ms % 1000;
    return `${pad(h)}:${pad(m)}:${pad(s)},${pad(r, 3)}`;
  };
  // 合成时片头占 1.8 秒、每两段之间有 0.18 秒黑场，字幕要对得上就得算进去
  let t = Math.round((Number(opts.offset) || 0) * 1000);
  const gap = Math.round((Number(opts.gap) || 0) * 1000);
  const rows = [];
  // 字幕文件也是导出的文本内容：按《人工智能生成合成内容标识办法》，文本类生成内容
  // 在起始位置加提示。做成 0-0.2 秒的首条标识字幕——挂在视频最开头（合成时 0-1.8 秒
  // 是片头卡片，无台词），不占用台词时间轴，音画对齐不受影响。
  rows.push(`1\n${stamp(0)} --> ${stamp(200)}\n（本字幕由人工智能辅助生成）\n`);
  for (let i = 0; i < list.length; i++) {
    const dur = Math.max(1, Number(list[i].seconds) || Number(list[i].dur) || 4);
    const start = t;
    t += dur * 1000;
    rows.push(`${i + 2}\n${stamp(start)} --> ${stamp(t)}\n${list[i].line}\n`);
    if (i < list.length - 1) t += gap;
  }
  return rows.join('\n');
}

/** 时间轴：合成、剪辑清单都用它 */
export function timelineOf(shots, clipSeconds = {}) {
  let t = 0;
  return (Array.isArray(shots) ? shots : []).map(s => {
    const sec = Number(clipSeconds[s.no]) || Number(s.dur) || 4;
    const row = { no: s.no, scene: s.scene, start: Number(t.toFixed(2)), end: Number((t + sec).toFixed(2)), seconds: sec, line: s.line || '' };
    t += sec;
    return row;
  });
}

/* ---------------- 小工具 ---------------- */

export function pickObject(raw) {
  const text = String(raw || '').replace(/\r/g, '');
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = fenced ? fenced[1] : text;
  const a = body.indexOf('{');
  const b = body.lastIndexOf('}');
  if (a < 0 || b <= a) return null;
  try {
    return JSON.parse(body.slice(a, b + 1).replace(/,\s*([\]}])/g, '$1').replace(/[“”]/g, '"'));
  } catch { return null; }
}

export function pickArray(raw) {
  const text = String(raw || '').replace(/\r/g, '');
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = fenced ? fenced[1] : text;
  const a = body.indexOf('[');
  const b = body.lastIndexOf(']');
  if (a < 0 || b <= a) return null;
  try {
    const v = JSON.parse(body.slice(a, b + 1).replace(/,\s*([\]}])/g, '$1').replace(/[“”]/g, '"'));
    return Array.isArray(v) ? v : null;
  } catch { return null; }
}

/** 风格下拉里要用的 */
/**
 * 画面风格。
 *
 * 每个风格有两件事：
 *   draw  —— 出图时提示词怎么写（决定模型画成"照片"还是"动画"）
 *   treat —— 本地怎么再加工一遍（决定最终画面像不像 2D 动画）
 *
 * 为什么要本地加工：免费出图模型对"动画"的理解经常是"带点插画感的照片"，
 * 直接拿去剪还是"照片在平移"。做一次色阶量化 + 描边 + 纸纹之后，
 * 出来才真的像赛璐璐动画 / 漫画 / 水墨。
 */
export const FILM_STYLES = [
  /* ---- 动画 / 动漫 ---- */
  {
    id: 'cel', name: '日式赛璐璐', group: '动画', draw: 'anime', treat: 'toon',
    block: '日式赛璐璐动画风格，干净均匀的勾线，平涂上色，明确的明暗分界线，手绘动画背景，人物比例写实偏美型',
    lut: '高明度，饱和度适中，暗部偏蓝紫'
  },
  {
    id: 'guoman', name: '国漫厚涂', group: '动画', draw: 'anime', treat: 'toon',
    block: '国漫厚涂风格，笔触厚实，冷暖对比强烈，写实比例，电影级构图，细节丰富',
    lut: '暖橙主光，青蓝暗部，中高饱和'
  },
  {
    id: 'shuimo', name: '水墨动画', group: '动画', draw: 'ink', treat: 'ink',
    block: '中国水墨动画风格，墨分五色，留白讲究，写意笔触，宣纸肌理，淡彩点染',
    lut: '近单色，宣纸暖白，重墨处偏冷'
  },
  {
    id: 'clay', name: '黏土定格', group: '动画', draw: 'clay', treat: 'clay',
    block: '黏土定格动画风格，手工捏塑质感，柔和棚拍光，真实布料与黏土纹理，微缩布景',
    lut: '暖调，低对比，肤色偏陶土'
  },
  {
    id: 'pixel', name: '像素动画', group: '动画', draw: 'pixel', treat: 'pixel',
    block: '像素艺术风格，16 位色，硬边像素块，复古游戏画面，明确的色阶',
    lut: '高饱和，硬色阶，深蓝暗部'
  },
  /* ---- 漫画 / 绘本 ---- */
  {
    id: 'comic', name: '黑白漫画', group: '漫画', draw: 'comic', treat: 'comic',
    block: '黑白漫画风格，网点纸效果，强对比墨线，速度线与集中线，分镜感强',
    lut: '纯黑白，中间调用网点'
  },
  {
    id: 'water', name: '水彩绘本', group: '漫画', draw: 'water', treat: 'water',
    block: '水彩绘本风格，透明水色层层晕染，纸张纹理可见，柔和边缘，温暖明亮',
    lut: '低饱和高明度，暖黄纸底'
  },
  /* ---- 电影 / 实拍感 ---- */
  ...AI_STYLES.filter(x => !['anime'].includes(x.id)).map(x => ({ ...x, group: '电影', draw: 'photo' })),
  {
    id: 'anime', name: '国风动漫', group: '动画', draw: 'anime', treat: 'toon',
    block: '二次元动画风格，国风配色，线条干净，赛璐璐上色',
    lut: '高饱和明快，蓝绿偏清，暗部不死黑'
  }
];

/** 按 id 找风格；找不到回落到「日式赛璐璐」——动态漫的默认观感最稳 */
export function filmStyleById(id) {
  return FILM_STYLES.find(x => x.id === id) || FILM_STYLES[0];
}

/** 风格分组，用于界面上分区展示 */
export function styleGroups() {
  const order = ['动画', '漫画', '电影'];
  return order
    .map(g => ({ group: g, items: FILM_STYLES.filter(x => (x.group || '电影') === g) }))
    .filter(g => g.items.length);
}
