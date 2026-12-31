/**
 * AI 短剧提示词表。
 *
 * 要解决的是用户实测出来的四个卡壳根因：
 *   1. 切换生硬   → 每个镜头都给「怎么接下一镜」，跨场用遮挡/声音先入/动作接着切
 *   2. 画面不动   → 一行一个动作，写清起点终点，一个动作不超过 5 秒
 *   3. 人物场景变样 → 一致性锚点：同一角色的定妆描述在所有镜头里逐字相同
 *   4. 空间不清   → 每镜带场景块（环境 + 光线方向）
 *
 * 本轮按 ai-short-drama-storyboard-prompt 的实地经验补了四件事：
 *   · 负向词按镜型自动加载（特写加面部/妆造，台词镜加口型，有道具加道具组）
 *   · 三类模型语法：关键词式（可灵）/ 结构化式（即梦）/ 自然语言式（Veo、Runway、Sora）
 *   · 每镜回写 [CONSISTENCY] 元数据，并按 8–10 镜检查锚点镜间隔
 *   · 转场混用检查 + 按风格给 LUT 方向（AI 短剧最大痛点是每段色差）
 *
 * 台词不放画面里（AI 生成的文字全是乱码、语音不可靠），单独一列给后期。
 */
import { buildShots, collectNames } from './storyboard.js';
import { directorStyleById, directorKeywordLine } from './director-styles.js';

/** 风格块。写进每一条提示词，跨镜一致才有统一的片子质感 */
export const AI_STYLES = [
  {
    id: 'real', name: '写实电影感',
    block: '写实风格，电影感光影，35mm 胶片质感，自然光效，画面干净',
    lut: '暖调轻对比，高光收柔，轻胶片颗粒'
  },
  {
    id: 'anime', name: '动漫国风',
    block: '二次元动画风格，国风配色，线条干净，赛璐璐上色',
    lut: '高饱和明快，蓝绿偏清，暗部不死黑'
  },
  {
    id: 'xianxia', name: '国风仙侠',
    block: '国风仙侠美学，水墨意境，飘逸衣袂，云雾缭绕，电影级构图',
    lut: '暖金加暗红，低饱和雾气，高光柔散'
  },
  {
    id: 'wasteland', name: '末世废土',
    block: '末世废土风，低饱和色调，粗颗粒，手持镜头晃动感，昏黄光线',
    lut: '冷蓝偏绿，低饱和高对比，粗颗粒'
  },
  {
    id: 'retro', name: '复古港风',
    block: '复古港风，高饱和暖色，霓虹光晕，90年代胶片质感',
    lut: '暖橙高饱和，青绿暗部，霓虹偏红'
  },
  {
    id: 'doc', name: '纪实手持',
    block: '纪实摄影风格，自然光，手持轻微晃动，真实环境声般的质感，不过度调色',
    lut: '接近原色，轻降饱和，暗部保留细节'
  },
  {
    id: 'bw', name: '黑白文艺',
    block: '黑白摄影，高对比硬光，颗粒细腻，构图克制，留白多',
    lut: '纯黑白，中间调偏硬，高光轻微溢出'
  },
  {
    id: 'cyber', name: '赛博霓虹',
    block: '赛博朋克，霓虹主光，湿地面反光，青蓝与品红对撞，夜景高对比',
    lut: '青蓝暗部，品红高光，高饱和'
  },
  {
    id: 'warm', name: '温暖生活流',
    block: '温暖生活质感，柔和自然光，浅景深，真实家居环境，干净通透',
    lut: '暖白偏黄，低对比，肤色红润'
  }
];

export function styleById(id) {
  return AI_STYLES.find(s => s.id === id) || AI_STYLES[0];
}

/**
 * 三类模型语法族。
 * 同一镜的语义内核不变，只换表达方式——这是"一镜 N 版"的做法。
 */
export const AI_MODELS = [
  { id: 'jimeng', name: '即梦 Seedance', family: 'structured', note: '字段化，一镜一段' },
  { id: 'kling', name: '可灵 Kling', family: 'keyword', note: '关键词式，逗号分隔' },
  { id: 'veo', name: 'Veo', family: 'natural', note: '自然语言整句' },
  { id: 'runway', name: 'Runway', family: 'natural', note: '自然语言整句' },
  { id: 'sora', name: 'Sora', family: 'natural', note: '自然语言整句' }
];

export function modelById(id) {
  return AI_MODELS.find(m => m.id === id) || AI_MODELS[0];
}

/* ------------------------------------------------------------------ *
 * 一、从剧本里抽一致性锚点
 * ------------------------------------------------------------------ */

/**
 * 解析 AI 短剧化之后的剧本，抽出每个角色的定妆、每个场景的空间与光线。
 *
 * AI 短剧化会在每场写出：
 *   【空间】…环境、位置、距离、遮挡…
 *   【定妆】小周：21岁男生，黑色短发…；小林：…
 *   【收尾画面】…
 *   【下一场从哪接】…
 *
 * 跨场同一个角色的定妆可能写得略有出入——AI 换一场就换脸，九成出在这。
 * 这里取最长的一份作为唯一口径（最长通常最完整），并把冲突记录下来给界面提示。
 */
export function parseAnchors(script) {
  const text = String(script || '');
  const lines = text.split(/\r?\n/);

  const characters = new Map();   // name -> { name, look, scenes:Set, conflict:bool }
  const scenes = new Map();       // '场1' -> { label, space, light, endFrame, nextHook, head }
  let curLabel = '';

  const sceneKey = l => {
    const m = l.match(/^\s*场\s*(\d+)/);
    return m ? '场' + m[1] : '';
  };

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;

    const sk = sceneKey(line);
    if (sk) {
      curLabel = sk;
      if (!scenes.has(sk)) scenes.set(sk, { label: sk, space: '', light: '', endFrame: '', nextHook: '', head: line });
      else scenes.get(sk).head = scenes.get(sk).head || line;
      continue;
    }

    const grab = tag => {
      const m = line.match(new RegExp('【' + tag + '】\\s*(.+)$'));
      return m ? m[1].trim() : '';
    };

    const space = grab('空间');
    if (space && curLabel) {
      const sc = scenes.get(curLabel);
      sc.space = sc.space ? sc.space + ' ' + space : space;
      sc.light = pickLight(space) || sc.light;
      continue;
    }

    const cast = grab('定妆');
    if (cast) {
      // 「小周：男，20岁，黑色短发。小林：女生，齐肩黑发，戴眼镜」→ 拆成每人一条。
      // 分隔符不固定：模型有时用分号，有时用句号，所以用「下一个 名字：」当边界，
      // 而不是按标点硬切——按标点切会把两个人并成一条，锚点就废了。
      const re = /([一-龥A-Za-z]{2,5})\s*[：:]\s*(.+?)(?=\s*[一-龥A-Za-z]{2,5}\s*[：:]|$)/g;
      let m;
      while ((m = re.exec(cast))) {
        const name = m[1].trim();
        const look = m[2].trim().replace(/^[。．.；;，,\s]+/, '').replace(/[。．.\s]+$/, '');
        if (!look) continue;
        const prev = characters.get(name);
        if (!prev) {
          characters.set(name, { name, look, scenes: new Set(curLabel ? [curLabel] : []), conflict: false });
        } else {
          if (curLabel) prev.scenes.add(curLabel);
          if (prev.look !== look) {
            prev.conflict = true;
            // 取最长的一份当唯一口径：短的多半是漏写，不是另一个人
            if (look.length > prev.look.length) prev.look = look;
          }
        }
      }
      continue;
    }

    if (curLabel) {
      const sc = scenes.get(curLabel);
      const end = grab('收尾画面');
      if (end) { sc.endFrame = end; continue; }
      const hook = grab('下一场从哪接');
      if (hook) { sc.nextHook = hook; continue; }
    }
  }

  return { characters: [...characters.values()], scenes: [...scenes.values()] };
}

/** 从空间描写里摘出光线那一句。摘不到就按场次头的日/夜推 */
function pickLight(space) {
  const parts = String(space || '').split(/[。；;，,]/).map(s => s.trim()).filter(Boolean);
  const hit = parts.find(p => /光|照|亮|阴|晴|夜|灯|影/.test(p));
  return hit || '';
}

function lightOfScene(sceneLabel, head, anchors) {
  const sc = anchors && anchors.scenes.find(x => x.label === sceneLabel);
  if (sc && sc.light) return sc.light;
  const h = String(head || '');
  if (/夜/.test(h)) return '夜间灯光，暖色光源，环境偏暗';
  if (/日|晨|黄昏|傍晚/.test(h)) return '自然日光，柔和侧光';
  if (/内景/.test(h)) return '室内柔光，顶灯与窗光混合';
  if (/外景/.test(h)) return '室外自然光，天空散射光';
  return '自然光，柔和均匀';
}

/* ------------------------------------------------------------------ *
 * 二、负向提示词：按镜型自动加载，总量压在 30 条以内
 * ------------------------------------------------------------------ */

/**
 * 负向词不是越多越好：超过 30 个短语后边际收益趋零，甚至会干扰。
 * 英文优先——多数模型的负向词库按英文训练。
 */
const NEG_BASE = [
  'deformed face', 'distorted facial features', 'extra fingers', 'deformed hands',
  'bad proportions', 'mutated limbs', 'garbled text', 'watermark', 'signature', 'logo',
  'low resolution', 'blurry', 'jpeg artifacts', 'noisy', 'oversharpened',
  'flickering', 'style drift', 'scene morphing'
];
const NEG_SAFE = ['nsfw', 'gore', 'minors in inappropriate context', 'real celebrity likeness'];

const NEG_EXTRA = {
  face: ['asymmetric eyes', 'cross-eyed', 'plastic skin', 'face morphing'],
  lip: ['lip sync error', 'mouth distortion', 'mismatched mouth movement', 'teeth artifacts'],
  hand: ['missing fingers', 'fused fingers', 'twisted fingers', 'extra arms'],
  prop: ['melted object', 'deformed prop', 'floating object', 'object merging with hand'],
  crowd: ['crowd chaos', 'indistinct faces in crowd', 'duplicated person', 'merged bodies'],
  scene: ['background shifting', 'inconsistent environment', 'color shifting', 'color banding'],
  // 妆造放最后：按参考件的降级顺序，超量时优先丢它
  makeup: ['smudged makeup', 'lipstick bleeding', 'clumped eyelashes', 'caked foundation',
    'over-smooth skin', 'wig-like hair']
};

const PROP_RE = /钥匙|手机|照片|信|纸|杯|碗|刀|钱|包|药|烟|酒|伞|书|笔|卡|票|镜子|箱|袋|花|饭盒|钥匙串/;
const CROWD_RE = /人群|排队|队伍|食堂|教室|广场|街|车站|地铁|公交|乘客|观众|全班|宿舍楼/;

/**
 * 这一镜该带哪些负向词。
 * 顺序固定：基础 18 + 合规 4 永远在前，超 30 条时从尾部裁——
 * 也就是先舍弃妆造、场景、群演，保留面部/画质/合规/口型。
 */
export function negativeFor(shot) {
  const out = [...NEG_BASE, ...NEG_SAFE];
  const size = String(shot.size || '');
  const visual = String(shot.visual || '');
  const isClose = /特写|近景/.test(size);

  if (isClose) out.push(...NEG_EXTRA.face);
  if (shot.line) out.push(...NEG_EXTRA.lip);
  if (/手|指|拿|握|攥|递|接|翻|写|摸|捏/.test(visual)) out.push(...NEG_EXTRA.hand);
  if (PROP_RE.test(visual)) out.push(...NEG_EXTRA.prop);
  if (CROWD_RE.test(visual)) out.push(...NEG_EXTRA.crowd);
  if (!shot.line && /空镜|环境|定场/.test(String(shot.note || ''))) out.push(...NEG_EXTRA.scene);
  if (isClose) out.push(...NEG_EXTRA.makeup);

  return [...new Set(out)].slice(0, 30);
}

/* ------------------------------------------------------------------ *
 * 三、拼每一条提示词
 * ------------------------------------------------------------------ */

const CAMERA_TEXT = {
  固定: '固定机位', 推: '缓慢推近', 拉: '缓慢拉远', 摇: '缓慢摇摄',
  移: '横向移动', 跟: '跟拍', 升降: '垂直升降', 甩: '快速甩镜'
};

/** 运镜简写展开。只写「固定」模型可能理解成画面静止，写「固定机位」才明确 */
export function cameraText(camera) {
  const key = String(camera || '').trim();
  return CAMERA_TEXT[key] || key || '固定机位';
}

/** 把一镜拆成语法无关的语义块：主体 / 动作 / 镜头 / 光影 / 风格 / 台词 */
function shotParts(shot, anchors, styleId, opts = {}) {
  const style = styleById(styleId);
  const withLine = opts.withLine !== false;
  const sc = anchors.scenes.find(x => x.label === shot.scene);
  const char = findChar(shot, anchors);
  const isEstablishing = shot.note === '定场镜头';

  let subject = '';
  let action = '';
  let line = '';

  if (isEstablishing) {
    // 定场镜：给完整空间块（这是空间感的来源，截断了就白写），不重复角色锚点
    subject = (sc && sc.space)
      ? sc.space.replace(/[。\.]\s*$/, '')
      : String(shot.visual || '').replace(/（定场）\s*$/, '').replace(/[。\.]\s*$/, '');
    action = '空镜，画面里只有环境和光线，没有人物走动';
  } else if (char) {
    subject = `${char.name}（${char.look}）`;
    if (shot.line) {
      // 对白镜：台词是主体，动作只给一个最小姿态，别用占位废话占掉 5 秒
      const tone = parseTone(shot.visual, char);
      action = tone ? `${tone}地看着对方` : '看着对方';
      line = withLine
        ? `开口说道："${shot.line.replace(/[。\.]\s*$/, '')}"`
        : '嘴唇微动，不说话';
    } else {
      let a = String(shot.visual || '').trim();
      if (a.startsWith(char.name)) a = a.slice(char.name.length).replace(/^[，,。\s（(]+/, '');
      action = a.replace(/[。\.]\s*$/, '') || `${char.name}微微动了一下`;
    }
  } else {
    action = String(shot.visual || '').trim().replace(/[。\.]\s*$/, '') || '画面静止片刻';
  }

  const camera = `${shot.size || '中景'}，${cameraText(shot.camera)}`;
  // 定场镜的空间块里往往已经写了光线，别再重复一遍
  const spaceHasLight = isEstablishing && /光|照|灯|亮|影/.test(String(sc && sc.space || ''));
  const light = spaceHasLight ? '' : lightOfScene(shot.scene, shot.head, anchors);

  return { subject, action, camera, light, style: style.block, line, isEstablishing };
}

/** 关键词式（可灵 / Vidu）：逗号分隔，一致性锚点放前面 */
function formatKeyword(p) {
  return [p.subject, p.action, p.camera, p.light, p.style, p.line].filter(Boolean).join('，');
}

/** 结构化式（即梦 Seedance）：字段化，一镜一段 */
function formatStructured(p) {
  const lines = [
    `【主体】${p.subject}`,
    `【动作】${p.action}`
  ];
  if (p.line) lines.push(`【台词】${p.line}`);
  lines.push(`【镜头】${p.camera}`);
  if (p.light) lines.push(`【光影】${p.light}`);
  lines.push(`【风格】${p.style}`);
  return lines.join('\n');
}

/** 自然语言式（Veo / Runway / Sora）：完整句子，按叙事顺序 */
function formatNatural(p) {
  const s1 = p.subject ? `${p.subject}。` : '';
  const s2 = `${p.action}。`;
  const s3 = `镜头是${p.camera}。`;
  const s4 = p.light ? `光线：${p.light}。` : '';
  const s5 = `${p.style}。`;
  const s6 = p.line ? `${p.line}。` : '';
  return (s1 + s2 + s3 + s4 + s5 + s6).replace(/。。/g, '。');
}

/** 一镜的完整提示词。默认关键词式，保持老接口的行为 */
export function shotPrompt(shot, anchors, styleId, opts = {}) {
  return formatKeyword(shotParts(shot, anchors, styleId, opts));
}

/** 按选定模型输出提示词 */
export function shotPromptFor(shot, anchors, styleId, modelId, opts = {}) {
  const p = shotParts(shot, anchors, styleId, opts);
  const family = modelById(modelId).family;
  if (family === 'structured') return formatStructured(p);
  if (family === 'natural') return formatNatural(p);
  return formatKeyword(p);
}

/** 对白镜的 visual 形如「小周（低声）」，把括号里的情绪提示取出来 */
function parseTone(visual, char) {
  const m = String(visual || '').match(/^[一-龥A-Za-z]{2,5}\s*[（(]\s*([^）)]+)\s*[）)]/);
  return m ? m[1].trim() : '';
}

function findChar(shot, anchors) {
  const v = String(shot.visual || '');
  // 对白镜的 visual 是「小周（低声）」，动作镜是「小周把钥匙…」，都从名字开头找
  return anchors.characters.find(c => v.startsWith(c.name)) || null;
}

/** 从定妆里挑出服装那一句，写进一致性元数据 */
function pickOutfit(look) {
  const parts = String(look || '').split(/[，,。；;]/).map(s => s.trim()).filter(Boolean);
  const hits = parts.filter(p => /衣|裤|裙|外套|衬衫|鞋|帽|围巾|背包|制服|卫衣/.test(p));
  return hits.slice(0, 2).join('，');
}

/** 稳定性：同一场景同一角色共用一个 seed，能明显减少漂移 */
function seedOf(key) {
  let h = 0;
  for (let i = 0; i < String(key).length; i++) h = (h * 31 + String(key).charCodeAt(i)) % 999983;
  return 100000 + (h % 900000);
}

/** 每镜尾部的机器可读固定段，喂给后续工具链用 */
function consistencyMeta(shot, anchors, styleId, dir = null) {
  const char = findChar(shot, anchors);
  // 选了导演视觉风格时把六维关键词并进元数据：风格是全片口径，逐镜都要带上
  const dirPart = dir ? `; dir=${dir.id}; dirk=${directorKeywordLine(dir)}` : '';
  return `[CONSISTENCY] char=${char ? char.name : 'none'}; outfit=${pickOutfit(char && char.look) || 'none'}; scene=${shot.scene}; style=${styleId}${dirPart}; seed=${seedOf(shot.scene + (char ? char.name : 'env'))}`;
}

/* ------------------------------------------------------------------ *
 * 三·B、从 AI 镜头脚本生成提示词
 * ------------------------------------------------------------------ */

/**
 * AI 镜头脚本每一条已经写清了空间、动作、变化、光线，比按行拆出来的镜头细得多。
 * 这里只负责把它按模型语法拼成提示词，并补上负向词与一致性元数据。
 *
 * @param {Array} shots  shotscript.js 解析出来的镜头
 * @param {object} opts { cast, style, model, withLine }
 */
export function buildShotPromptsFromShots(shots, opts = {}) {
  const styleId = opts.style || 'real';
  const modelId = opts.model || 'jimeng';
  const withLine = opts.withLine !== false;
  const cast = (opts.cast || []).filter(c => c && c.name && c.look);
  const list = Array.isArray(shots) ? shots : [];
  const style = styleById(styleId);
  const dir = directorStyleById(opts.directorStyle || '');
  const family = modelById(modelId).family;

  const charOf = s => cast.find(c => String(s.space + s.visual).includes(c.name)) || null;

  const out = list.map(s => {
    const char = charOf(s);
    const space = String(s.space || '').trim().replace(/[。.]$/, '');
    let action = String(s.visual || '').trim().replace(/[。.]$/, '');
    // 主体已经写了「小周（定妆）」，动作里再以名字开头会重复三遍
    if (char && action.startsWith(char.name)) {
      action = action.slice(char.name.length).replace(/^[，,。\s]+/, '');
    }
    const change = String(s.change || '').trim().replace(/[。.]$/, '');
    const light = String(s.light || '').trim().replace(/[。.]$/, '');
    const camera = `${s.size || '中景'}，${cameraText(s.camera)}`;
    const look = char ? `${char.name}（${char.look}）` : '';
    const lineText = s.line ? (withLine ? `开口说道："${s.line}"` : '嘴唇微动，不说话') : '';

    let prompt;
    if (family === 'structured') {
      const lines = [];
      if (space) lines.push(`【空间】${space}`);
      if (look) lines.push(`【主体】${look}`);
      if (action) lines.push(`【动作】${action}`);
      if (change) lines.push(`【变化】${change}`);
      lines.push(`【镜头】${camera}`);
      if (light) lines.push(`【光线】${light}`);
      lines.push(`【风格】${style.block}`);
      if (lineText) lines.push(`【台词】${lineText}`);
      prompt = lines.join('\n');
    } else if (family === 'natural') {
      prompt = [
        space ? `${space}。` : '',
        look ? `${look}。` : '',
        action ? `${action}。` : '',
        change ? `画面里发生变化：${change}。` : '',
        `镜头是${camera}。`,
        light ? `光线：${light}。` : '',
        `${style.block}。`,
        lineText ? `${lineText}。` : ''
      ].filter(Boolean).join('').replace(/。。/g, '。');
    } else {
      prompt = [space, look, action, change ? `画面变化：${change}` : '', camera,
        light, style.block, lineText].filter(Boolean).join('，');
    }

    return {
      no: s.no,
      scene: s.scene,
      dur: s.dur,
      size: s.size,
      camera: s.camera,
      head: '',
      visual: s.visual,
      change: s.change,
      line: s.line || '',
      sound: s.sound || '',
      note: '',
      transition: s.transition || '',
      prompt,
      negative: negativeFor({ size: s.size, visual: `${s.space} ${s.visual}`, line: s.line || '', note: '' }).join(', '),
      seed: seedOf(`${s.scene}:${char ? char.name : 'env'}`),
      meta: `[CONSISTENCY] char=${char ? char.name : 'none'}; outfit=${pickOutfit(char && char.look) || 'none'}; scene=${s.scene}; style=${styleId}${dir ? `; dir=${dir.id}; dirk=${directorKeywordLine(dir)}` : ''}; seed=${seedOf(`${s.scene}:${char ? char.name : 'env'}`)}`
    };
  });

  // 体检直接复用前面那套（转场种类 / 角色空档）
  const counts = {};
  for (const s of out) {
    const kind = String(s.transition || '').split(/[｜；;，,]/)[0].trim() || '未写';
    counts[kind] = (counts[kind] || 0) + 1;
  }
  const seen = new Map();
  out.forEach((s, i) => {
    const char = charOf(s);
    if (!char) return;
    if (!seen.has(char.name)) seen.set(char.name, []);
    seen.get(char.name).push(i + 1);
  });
  const anchorGaps = [];
  for (const [name, idxs] of seen) {
    if (idxs.length < 2) continue;
    let max = 0, from = 0, to = 0;
    for (let i = 1; i < idxs.length; i++) {
      const gap = idxs[i] - idxs[i - 1] - 1;
      if (gap > max) { max = gap; from = idxs[i - 1]; to = idxs[i]; }
    }
    if (max >= 6) anchorGaps.push({ name, gap: max, from, to });
  }

  return {
    shots: out,
    anchors: { characters: cast, scenes: [] },
    warnings: [],
    analysis: {
      transitionKinds: Object.keys(counts),
      counts,
      anchorGaps,
      seconds: out.reduce((sum, x) => sum + (Number(x.dur) || 0), 0)
    }
  };
}

/* ------------------------------------------------------------------ *
 * 四、拆镜头 + 生成整张表
 * ------------------------------------------------------------------ */

const SOUND_MAP = [
  [/门/, '门轴声'], [/窗/, '窗户声'], [/手机|电话|屏幕/, '手机震动声'], [/走|路|脚步/, '脚步声'],
  [/跑|追/, '跑步声'], [/钥匙/, '钥匙串轻响'], [/雨/, '雨声'], [/风/, '风声'], [/钟|铃/, '铃声'],
  [/碗|筷|吃|饭/, '餐具碰撞声'], [/车|驾|驶/, '引擎声'], [/哭|泣/, '压抑的哭声'], [/笑/, '笑声'],
  [/呼吸|喘/, '呼吸声'], [/书|笔|纸/, '翻纸声'], [/水|倒|喝/, '水声'], [/衣|脱|穿/, '衣物摩擦声']
];

function soundOf(text) {
  const t = String(text || '');
  for (const [re, s] of SOUND_MAP) if (re.test(t)) return s;
  return '';
}

/**
 * 合并过碎的动作镜。
 *
 * AI 短剧化会把一个动作拆成好几行写细，buildShots 又一行一镜，
 * 结果一场戏拆出二十多个 2–3 秒的碎片。但视频模型单条就 5–10 秒，
 * 碎镜既多花钱又接不上。
 *
 * 规则：同场、同角色、同景别、都没有台词的连续动作，合成一条，
 * 时长到 7 秒为止。对白镜不合并——两条台词塞进一条，
 * 模型要在一段里对口型两次，必然崩。
 */
function mergeActionShots(shots, anchors) {
  const leadOf = v => {
    const t = String(v || '');
    const hit = (anchors.characters || []).find(c => c.name && t.startsWith(c.name));
    return hit ? hit.name : '';
  };

  const out = [];
  for (const s of shots) {
    const prev = out[out.length - 1];
    const mergeable = prev
      && !prev.line && !s.line
      && prev.note !== '定场镜头' && s.note !== '定场镜头'
      && prev.scene === s.scene
      && prev.size === s.size
      && prev.camera === s.camera
      && leadOf(prev.visual) === leadOf(s.visual)
      && (Number(prev.dur) + Number(s.dur)) <= 7;
    if (mergeable) {
      // 合并后的画面要保留角色名开头——findChar 靠它认人，锚点不能丢
      const name = leadOf(s.visual);
      let add = String(s.visual).trim().replace(/[。.\s]+$/, '');
      if (name && add.startsWith(name)) add = add.slice(name.length).replace(/^[，,。\s]+/, '');
      prev.dur = Number(prev.dur) + Number(s.dur);
      prev.visual = prev.visual.replace(/[。.\s]+$/, '') + '，' + add;
      prev.note = prev.note || s.note;
      continue;
    }
    out.push({ ...s });
  }
  return out;
}

/**
 * 生成 AI 短剧提示词表。
 *
 * @returns {{shots:Array, anchors:Object, warnings:string[], analysis:Object}}
 *   shots[i] = { no, scene, dur, size, camera, prompt, negative, line, sound, transition, note, seed, meta }
 */
export function buildShotPrompts(script, opts = {}) {
  const wps = Number(opts.wps) || 4.5;
  const styleId = opts.style || 'real';
  const modelId = opts.model || 'jimeng';
  const withLine = opts.withLine !== false;
  const text = String(script || '').trim();
  if (!text) {
    return { shots: [], anchors: { characters: [], scenes: [] }, warnings: [], analysis: emptyAnalysis() };
  }

  // 角色定妆：优先用界面上改过的（用户可能手动补全），否则从剧本解析
  const parsed = parseAnchors(text);
  const anchors = opts.anchors && opts.anchors.characters ? opts.anchors : parsed;
  const warnings = [];
  // 剧本里到底有没有【定妆】行——要在兜底猜名字之前判断，
  // 不然猜出名字后这个提示就永远不出现了，用户不知道该跑去跑 AI 短剧化。
  const hadCast = parsed.characters.length > 0;

  // 从台词和【人物】行认出所有出场角色，缺锚点的补一条空的。
  //
  // 只补「一个都没有」是不够的：模型写【定妆】时经常漏掉配角
  // （只写主角），那种角色会安静地每镜换脸，界面上还没有任何警告。
  // 补空条目之后，「定妆太短」那条检查就能把它点出来。
  // 注意 collectNames 返回的是 Set，不是数组，不能直接 .slice()。
  for (const n of Array.from(collectNames(text)).slice(0, 8)) {
    if (!anchors.characters.some(c => c.name === n)) {
      anchors.characters.push({ name: n, look: '', scenes: new Set(), conflict: false });
    }
  }

  if (!hadCast) {
    warnings.push('没在剧本里找到【定妆】行。先跑一次「AI 短剧化」润色，或在上面手动补角色外形，否则每个镜头人物都不一样。');
  }
  // 角色描叙太短 = 等于没写，AI 照样换脸，必须提醒
  const thin = anchors.characters.filter(c => !c.look || c.look.replace(/[，,。.\s]/g, '').length < 8);
  if (thin.length) {
    warnings.push(`${thin.map(c => c.name).join('、')} 的定妆太短（不足 8 字），AI 每镜都会换脸——去上面补全年龄、发型、服装。`);
  }
  if (anchors.characters.some(c => c.conflict)) {
    warnings.push('有角色在不同场次的定妆不一致，已自动取最完整的一份。要改就改上面锚点里的那一条。');
  }

  // 镜头拆分复用分镜工坊那一套：一处逻辑，两处输出。
  // 合并在编号之前：AI 短剧化后的碎动作合成 5–7 秒的片段。
  const base = mergeActionShots(buildShots(text, wps), anchors).map((s, i) => ({ ...s, no: i + 1 }));
  const shots = base.map((s, i) => {
    const next = base[i + 1] || null;
    const sc = anchors.scenes.find(x => x.label === s.scene);
    const merged = { ...s, head: sc ? sc.head : '' };
    return {
      no: s.no,
      scene: s.scene,
      dur: s.dur,
      size: s.size,
      camera: s.camera,
      head: sc ? sc.head : '',
      visual: s.visual,
      line: s.line || '',
      // 音效只从画面动作推：从台词推会误匹配（"又忘带饭卡了"会推出餐具声）
      sound: soundOf(s.visual),
      note: s.note || '',
      transition: transitionOf(s, next, sc),
      prompt: shotPromptFor(merged, anchors, styleId, modelId, { withLine }),
      negative: negativeFor(merged).join(', '),
      seed: seedOf(s.scene + ((findChar(merged, anchors) || {}).name || 'env')),
      meta: consistencyMeta(merged, anchors, styleId, directorStyleById(opts.directorStyle || ''))
    };
  });

  const analysis = analyzeShots(shots);

  // 锚点镜间隔：同一角色连续超过 10 镜没出现，再出现时最容易换脸
  for (const g of analysis.anchorGaps) {
    if (g.gap > 10) {
      warnings.push(`${g.name} 有 ${g.gap} 镜没出现（镜${g.from}–镜${g.to}）。中间建议补一个锚点镜：正脸、光线清楚、只拍他一个人。`);
    }
  }
  // 转场：全硬切像 PPT，全叠化像拖沓，单集混用 3–4 种最稳
  if (shots.length >= 6) {
    if (analysis.transitionKinds.length <= 1) {
      warnings.push(`全片只用了一种转场（${analysis.transitionKinds[0] || '硬切'}），拼起来会像 PPT。至少混 3 种：硬切推进、遮挡换场、声音先入。`);
    } else if (analysis.transitionKinds.length > 4) {
      warnings.push(`用了 ${analysis.transitionKinds.length} 种转场，有点杂。单集控制在 3–4 种。`);
    }
  }

  return { shots, anchors, warnings, analysis };
}

function emptyAnalysis() {
  return { transitionKinds: [], anchorGaps: [], seconds: 0, counts: {} };
}

/**
 * 整表的体检：转场种类、每角色的最大空档、总时长。
 * 这三项是"每段单看都好、拼起来不像一部剧"的直接指标。
 */
export function analyzeShots(shots) {
  const list = shots || [];
  const counts = {};
  for (const s of list) {
    // transition 形如「硬切｜…」「遮挡入画｜…」，取竖线前的名字
    const kind = String(s.transition || '').split('｜')[0].trim() || '硬切';
    counts[kind] = (counts[kind] || 0) + 1;
  }

  // 每个角色的出镜位置：从 visual 开头认名字
  const seen = new Map();
  list.forEach((s, i) => {
    const v = String(s.visual || '');
    for (const name of new Set(Array.from(v.matchAll(/([\u4e00-\u9fa5]{2,4})(?=[把在坐站走拿握攥递接低抬转推拉]|$)/g)).map(m => m[1]))) {
      if (!seen.has(name)) seen.set(name, []);
      seen.get(name).push(i + 1);
    }
  });

  const anchorGaps = [];
  for (const [name, idxs] of seen) {
    if (idxs.length < 2) continue;
    let max = 0, from = 0, to = 0;
    for (let i = 1; i < idxs.length; i++) {
      const gap = idxs[i] - idxs[i - 1] - 1;
      if (gap > max) { max = gap; from = idxs[i - 1]; to = idxs[i]; }
    }
    if (max >= 6) anchorGaps.push({ name, gap: max, from, to });
  }

  return {
    transitionKinds: Object.keys(counts),
    counts,
    anchorGaps,
    seconds: list.reduce((s, x) => s + (Number(x.dur) || 0), 0)
  };
}

/** 这一镜怎么接下一镜。跨场是用户觉得"断断续续"的重灾区，写具体 */
function transitionOf(shot, next, scene) {
  if (!next) {
    return scene && scene.endFrame
      ? `淡出｜收在本场收尾画面：「${scene.endFrame}」`
      : '淡出｜收尾';
  }
  if (next.scene !== shot.scene) {
    // 跨场：优先用剧本里写的【下一场从哪接】
    if (scene && scene.nextHook) return `硬切｜${scene.nextHook}`;
    if (scene && scene.endFrame) {
      return `硬切｜本镜停在「${scene.endFrame}」，下一镜第一帧从同一动作接着拍`;
    }
    return '遮挡入画｜下一镜第一帧让人或物从镜头前划过，遮住的瞬间已经换了场景';
  }
  // 同一场景：默认硬切最稳。首尾帧接法只提示一次，别每行都刷屏
  if (shot.note === '定场镜头') return '硬切｜同场景，定场后进入动作';
  if (next.note === '定场镜头') return '硬切｜进入下一场的定场';
  if (shot.no === 2) return '尾帧接首帧｜同场景内动作连续，首镜可用本镜尾帧当下一镜首帧';
  return '硬切｜同场景，动作连续';
}

/* ------------------------------------------------------------------ *
 * 五、导出
 * ------------------------------------------------------------------ */

/**
 * 整表复制/导出用的纯文本，按「5 段式」结构组织：
 *   核心主题 → 人物与场景 → 氛围与质感 → 镜头规则 → 分镜节拍
 * 5 段式是开源提示词方法论里被验证过的骨架（结构不受版权保护，
 * 这里的中文实现为自行撰写）；前面四段给模型定调，分镜节拍是逐镜正文。
 */
export function shotsToPromptText(shots, opts = {}) {
  const style = styleById(opts.style || 'real');
  const model = modelById(opts.model || 'jimeng');
  // 导演视觉风格：选了才动五段式——【氛围与质感】整段换风格块、【镜头规则】补运镜基调、【负向词】加反面清单。
  // 不选（'none'）就走通用电影感，五段式原样。
  const dir = directorStyleById(opts.directorStyle || '');
  const analysis = opts.analysis || analyzeShots(shots);
  const seconds = analysis.seconds || shots.reduce((s, x) => s + (Number(x.dur) || 0), 0);

  // 人物锚点：优先用调用方传来的 cast；没传就从提示词里认「名字（定妆）」
  let chars = (opts.cast || []).filter(c => c && c.name);
  if (!chars.length) {
    const seen = new Map();
    for (const s of shots) {
      for (const m of String(s.prompt || '').matchAll(/([一-龥A-Za-z]{2,5})（([^）]+)）/g)) {
        if (!seen.has(m[1]) || m[2].length > seen.get(m[1]).length) seen.set(m[1], m[2]);
      }
    }
    chars = [...seen].map(([name, look]) => ({ name, look }));
  }
  const charLine = chars.length
    ? chars.map(c => `${c.name}（${c.look || '定妆待补'}）`).join('；')
    : '（没认出角色定妆——先跑 AI 短剧化补【定妆】，否则每镜都会换脸）';
  const sceneLine = [...new Set(shots.map(s => s.scene).filter(Boolean))].join('、');

  // 【氛围与质感】：选了导演风格就用风格块整段接管（六维特征是全片口径），
  // 没选就维持「风格块 + 调色方向」的通用口径。
  const moodLine = dir
    ? `风格块：${dir.promptBlock}；统一 LUT 口径：全片同一色调（风格恒定：换场景只改场景与动作，六维特征不变——风格才是风格）。`
    : `${style.block}；调色方向：${style.lut}。全片套同一个 LUT，逐镜只微调曝光和白平衡——每镜换色调是多镜剪辑散架的第一原因。`;
  const head = [
    `AI 短剧提示词表 · ${model.name}（${model.note}）· ${style.name}${dir ? ' · ' + dir.name : ''}`,
    `共 ${shots.length} 镜 / 约 ${seconds} 秒`,
    '',
    `【核心主题】${style.name}${dir ? '｜' + dir.name : ''}｜AI 短剧｜约 ${seconds} 秒｜${shots.length} 镜剪辑${opts.theme ? '｜' + opts.theme : ''}`,
    `【人物与场景】人物：${charLine}。场景：${sceneLine || '见分镜节拍'}。`,
    `【氛围与质感】${moodLine}`,
    `【镜头规则】单镜 5–10 秒，一镜只做一件事；运镜写清从哪到哪，具体到「手持机位，带一点点像摄影师呼吸般的细微晃动」这类描述，不写空泛的「动感镜头」；台词不进画面提示词。${dir ? `运镜基调：${dir.dims.movement}。` : ''}`,
    `【负向词建议】避免：变形的脸和手指、多余肢体、乱码文字、水印、logo、模糊低清、画面闪烁、风格漂移、塑料皮肤、3D 塑感（模型有负向输入框就整块粘进去；每镜另有按镜型细化的负向词，见下方各行）。${dir ? `另避：${dir.avoid}。` : ''}`,
    '',
    '【分镜节拍】',
    ''
  ].join('\n');

  const rows = shots.map(s => [
    `镜${s.no}｜${s.scene}｜${s.size}｜${s.camera}｜${s.dur}s`,
    `画面：${s.prompt}`,
    s.negative ? `负向：${s.negative}` : '',
    s.line ? `台词（后期配音）：${s.line}` : '',
    s.sound ? `音效：${s.sound}` : '',
    `接下一镜：${s.transition}`,
    s.meta || '',
    ''
  ].filter(Boolean).join('\n'));

  const foot = [
    '用法：每镜一条提示词，粘进即梦或可灵；负向词填到模型的负向输入框（没有就忽略）。',
    '配音和字幕在剪映里后期加——AI 生成的语音和画面文字都不可用。',
    '一致性：同一角色的定妆在所有镜里逐字相同，别手动改单条——要改就全局改。',
    `转场：本片用了 ${analysis.transitionKinds.join(' / ') || '硬切'}，单集控制在 3–4 种最稳。`
  ].join('\n');

  return head + rows.join('\n') + '\n' + foot;
}
