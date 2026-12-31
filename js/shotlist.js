/**
 * 分镜表：AI 精拆的提示词 / 解析，以及纯本地的「分镜体检」。
 *
 * 体检规则来自 video-storyboard-generator 的逻辑检查清单：
 *   - 单镜时长上限（长片 15 秒，竖屏 12 秒）
 *   - 画面必须含主体 + 动作 + 环境
 *   - 相邻镜头不能连续同景别 / 同运镜
 *   - 每场要有定场镜头，全片要有特写，也要有全景
 *   - 台词时长要放得下这句话
 * 这些都是能纯本地判定的，不联网也能给意见。
 */
import { sceneHead } from './storyboard.js';
import { SHOT_SIZES, SHOT_CAMERAS } from './shot-recipes.js';

const SIZE_ALIAS = {
  远景: '远景', 大全景: '大全景', 全景: '全景', 中景: '中景', 中近景: '中近景',
  近景: '近景', 特写: '特写', 大特写: '大特写',
  中全景: '中景', 中近: '中近景', 半身: '中近景', 脸部: '特写', 局部: '特写'
};

const CAMERA_ALIAS = {
  固定: '固定', 固定镜头: '固定', 定镜: '固定', 静止: '固定',
  推: '推', 推近: '推', 缓推: '推', 推镜: '推',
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

const MODIFIERS = ['缓慢', '慢慢', '缓缓', '快速', '急速', '飞快', '微微', '轻轻', '轻微', '大幅', '略微', '慢', '快', '急'];

function stripModifiers(v) {
  let s = v;
  for (const m of MODIFIERS) {
    if (s.startsWith(m)) { s = s.slice(m.length); break; }
  }
  return s;
}

function pickEnum(value, alias, fallback, opts = {}) {
  const v = String(value || '').trim();
  if (!v) return fallback;
  if (alias[v]) return alias[v];

  // 「缓慢推近」先剥掉修饰词再认，「中景推近」靠包含关系认
  const stripped = stripModifiers(v);
  if (alias[stripped]) return alias[stripped];

  if (opts.contains) {
    const keys = Object.keys(alias).sort((a, b) => b.length - a.length);
    for (const k of keys) {
      if (k.length >= 2 && v.includes(k)) return alias[k];
    }
  }
  return fallback;
}

/** 把一整段剧本按场切开，超长时合并成若干块，避免一次请求太长 */
export function chunkScript(text, maxChars = 4200) {
  const t = String(text || '').trim();
  if (!t) return [];
  const lines = t.split(/\r?\n/);
  const scenes = [];
  let cur = [];
  for (const line of lines) {
    if (sceneHead(line) && cur.length) { scenes.push(cur.join('\n')); cur = []; }
    cur.push(line);
  }
  if (cur.length) scenes.push(cur.join('\n'));

  const chunks = [];
  let buf = '';
  for (const s of scenes) {
    if (buf && buf.length + s.length > maxChars) { chunks.push(buf); buf = ''; }
    if (s.length > maxChars) {
      // 单场就超长：按行硬切
      if (buf) { chunks.push(buf); buf = ''; }
      let rest = s;
      while (rest.length > maxChars) {
        let cut = rest.lastIndexOf('\n', maxChars);
        if (cut < 200) cut = maxChars;
        chunks.push(rest.slice(0, cut));
        rest = rest.slice(cut);
      }
      if (rest.trim()) buf = rest;
      continue;
    }
    buf = buf ? buf + '\n' + s : s;
  }
  if (buf.trim()) chunks.push(buf);
  return chunks;
}

/** AI 精拆的系统提示 */
export function systemStoryboard() {
  return '你是影视编导专业的现场分镜师。你做的分镜表要能直接发给摄影和剪辑：每个镜头写清景别、运镜、画面、声音、时长。你不追求花哨，追求可执行——学生用一台相机、一个三脚架、两盏灯就能拍出来。你只输出 JSON。';
}

export function buildShotListPrompt({ text, type = '5分钟短片', maxShot = 15, wps = 4.5, fromScene = 1 }) {
  const vertical = /竖屏/.test(type);
  return [
    `【任务】把下面这段剧本拆成分镜表。${vertical ? '这是竖屏短剧，构图偏中近景和特写，单镜不超过 12 秒。' : `单镜不超过 ${maxShot} 秒。`}`,
    '',
    '【硬性规则】',
    `1. 单镜时长不超过 ${vertical ? 12 : maxShot} 秒，超过就拆成两个镜头`,
    '2. 每一场的第一个镜头必须是定场镜头（全景或远景），让观众知道在哪儿',
    '3. 相邻镜头不要连续三个同景别；连续三个同运镜也要避免',
    '4. 画面写「谁 · 在做什么 · 在什么环境」，不要写情绪形容词',
    '5. 台词只能用原文里有的，一个字都不许新编；没有台词就填空字符串',
    '6. 音效写具体声音（雨声、塑料袋、手机震动），不要写"紧张的音乐"',
    '7. 转场只在换场时写：切 / 叠化 / 黑场 / 甩 / 遮挡；同一场内填空字符串',
    '8. 时长按台词字数估：中文约 ' + wps + ' 字/秒，动作镜头 2–4 秒',
    '',
    '【导演手法规则】每一镜都按这个标准写：',
    '1. 四要素齐：景别 + 构图 + 运镜 + 动作。构图（主体在画面哪一侧、有没有前景遮挡）写进「画面」；运镜写清起点和终点（如「从门框缓推到桌上的钥匙」）；动作写看得见的变化，不写心理活动',
    '2. 机位要具体：写清镜头感和机位高度（如「35mm 定焦贴近，机位与桌面齐平」），不要只写一个「特写」一笔带过',
    '3. 禁空洞词：不写「大片感」「电影质感」「绝美」——改成写具体的光线方向、色温和场面调度',
    '4. 声音只写现场声：环境音和动作音效（雨点打遮阳棚、钥匙串轻响），不要写配乐和情绪音乐',
    '5. 每镜至少留一处不完美细节：袖口起球、桌面水渍、路人没看镜头——真实感靠这些撑起来',
    '6. 相邻镜头的景别要有变化（硬性规则第 3 条），跨轴线时在「备注」里说明，避免观众找不到方向',
    '7. 转场写明方式（硬切 / 叠化 / 匹配剪辑——用形状或动作承接下一镜），只在换场时写',
    '',
    '【输出格式】只输出一个 JSON 数组，不要解释、不要 Markdown 代码块。每个元素：',
    '{"场次":"场1","景别":"全景","运镜":"固定","画面":"...","台词":"...","音效":"...","转场":"切","时长":4,"备注":"..."}',
    '',
    '【景别只能用】' + SHOT_SIZES.join(' / '),
    '【运镜只能用】' + SHOT_CAMERAS.join(' / '),
    '',
    `【场次从场${fromScene}开始编号】`,
    '',
    '------ 剧本开始 ------',
    String(text || '').slice(0, 4500),
    '------ 剧本结束 ------'
  ].join('\n');
}

/** 从模型输出里抽出 JSON 数组。模型经常包一层 ```json，也可能前后带解释。 */
export function extractJsonArray(raw) {
  const s = String(raw || '').replace(/\r/g, '');
  const fenced = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = fenced ? fenced[1] : s;
  const start = body.indexOf('[');
  const end = body.lastIndexOf(']');
  if (start < 0 || end <= start) return null;
  try {
    const arr = JSON.parse(body.slice(start, end + 1));
    return Array.isArray(arr) ? arr : null;
  } catch {
    // 常见毛病：尾逗号、中文引号
    try {
      const cleaned = body.slice(start, end + 1)
        .replace(/,\s*([\]}])/g, '$1')
        .replace(/[“”]/g, '"')
        .replace(/[‘’]/g, "'");
      const arr = JSON.parse(cleaned);
      return Array.isArray(arr) ? arr : null;
    } catch { return null; }
  }
}

/** 把模型给的字段规整成表格行；认不出的字段就退回默认值 */
export function normalizeShots(rows, startNo = 1) {
  if (!Array.isArray(rows)) return [];
  return rows.map((r, i) => {
    if (!r || typeof r !== 'object') return null;
    const scene = String(r['场次'] || r.scene || '').trim();
    const dur = Number(String(r['时长'] || r.dur || '').replace(/[^\d.]/g, ''));
    const visual = String(r['画面'] || r.visual || r['画面内容'] || '').trim();
    if (!visual && !String(r['台词'] || r.line || '').trim()) return null;
    return {
      no: startNo + i,
      scene: scene || '场1',
      size: pickEnum(r['景别'] || r.size, SIZE_ALIAS, '中景', { contains: true }),
      camera: pickEnum(r['运镜'] || r.camera, CAMERA_ALIAS, '固定'),
      visual,
      line: String(r['台词'] || r.line || '').trim(),
      sound: String(r['音效'] || r.sound || '').trim(),
      transition: String(r['转场'] || r.transition || '').trim(),
      dur: Math.max(1, Math.min(30, dur || 3)),
      note: String(r['备注'] || r.note || '').trim(),
      source: 'ai'
    };
  }).filter(Boolean);
}

/** 解析一次 AI 精拆的结果 */
export function parseShotList(raw, startNo = 1) {
  const arr = extractJsonArray(raw);
  return arr ? normalizeShots(arr, startNo) : [];
}

/**
 * 分镜体检。
 * @returns {{issues:Array, score:number, stats:object}}
 */
export function lintShots(shots, opts = {}) {
  const list = Array.isArray(shots) ? shots.filter(Boolean) : [];
  const maxShot = Number(opts.maxShot) || 15;
  const wps = Number(opts.wps) || 4.5;
  const issues = [];
  const add = (level, code, msg, fix, i = -1) => {
    issues.push({ level, code, msg, fix, i, no: i >= 0 && list[i] ? list[i].no : null });
  };

  if (!list.length) {
    return { issues: [], score: 0, stats: { count: 0, total: 0, scenes: 0, avg: 0 } };
  }

  /* 1. 单镜内容与时长 */
  list.forEach((s, i) => {
    if (!String(s.visual || '').trim()) add('err', 'empty-visual', `镜 ${s.no} 没有画面内容`, '写清谁在做什么、在什么环境', i);
    const dur = Number(s.dur) || 0;
    if (dur > maxShot) add('warn', 'too-long', `镜 ${s.no} 有 ${dur} 秒，超过单镜上限 ${maxShot} 秒`, '拆成两个镜头，或者删掉这段的一半', i);
    if (dur < 1) add('warn', 'too-short', `镜 ${s.no} 不到 1 秒，剪辑时会被吞掉`, '至少给 1.5 秒，除非是刻意的闪切', i);
    const line = String(s.line || '').replace(/\s/g, '');
    if (line && dur) {
      const need = line.length / wps;
      if (need > dur * 1.35) {
        add('warn', 'line-fast', `镜 ${s.no} 的台词 ${line.length} 字，${dur} 秒说不完`, `按 ${wps} 字/秒，这一镜至少要 ${Math.ceil(need + 0.5)} 秒`, i);
      }
    }
  });

  /* 2. 景别 / 运镜单调 */
  const runLen = (key, ignore = []) => {
    let start = 0;
    for (let i = 1; i <= list.length; i++) {
      const same = i < list.length && list[i][key] === list[start][key] && !ignore.includes(list[i][key]);
      if (!same) {
        if (i - start >= 3) add('warn', 'mono-' + key, `镜 ${list[start].no}–${list[i - 1].no} 连续 ${i - start} 个都是「${list[start][key]}」`, key === 'size' ? '中间换一个景别，观众才不会看困' : '至少插一个固定镜头或反方向运镜', start);
        start = i;
      }
    }
  };
  runLen('size');
  runLen('camera', ['固定']);

  /* 3. 全片景别覆盖 */
  const sizes = new Set(list.map(s => s.size));
  if (!sizes.has('特写') && !sizes.has('大特写')) add('warn', 'no-close', '全片没有一个特写', '至少给关键道具或情绪点一个特写，否则观众离人物太远');
  if (!sizes.has('全景') && !sizes.has('远景') && !sizes.has('大全景')) add('warn', 'no-wide', '全片没有全景 / 远景', '至少开场给一个全景，让观众知道空间关系');

  /* 4. 换场要重新定场 */
  for (let i = 1; i < list.length; i++) {
    if (list[i].scene !== list[i - 1].scene) {
      const first = list[i];
      if (!['全景', '远景', '大全景'].includes(first.size)) {
        add('info', 'no-establish', `${first.scene} 的第一个镜头是「${first.size}」，不是定场镜头`, '换场先给一个全景，观众才不会迷失', i);
      }
    }
  }

  /* 5. 整体节奏 */
  const total = list.reduce((sum, s) => sum + (Number(s.dur) || 0), 0);
  const avg = total / list.length;
  if (avg > 9) add('warn', 'slow-cut', `平均每个镜头 ${avg.toFixed(1)} 秒，整体偏拖`, '把对话拆成反打，或者删掉没有新信息的镜头');
  if (avg < 1.6 && list.length > 6) add('info', 'fast-cut', `平均每个镜头 ${avg.toFixed(1)} 秒，切得很碎`, '确认这是刻意的节奏，不是不会拍长镜头');

  const scenes = new Set(list.map(s => s.scene)).size;
  if (list.length < scenes * 2) add('info', 'too-few', `一共 ${scenes} 场，只有 ${list.length} 个镜头`, '每场至少 2–3 个镜头，否则剪辑没有选择');

  /* 6. 结尾 */
  const last = list[list.length - 1];
  if (last.size === '大特写' && !last.line) add('info', 'end-close', '结尾停在无台词的大特写', '确认这是有意的收束，否则容易显煽情');

  const penalty = issues.reduce((sum, it) => sum + (it.level === 'err' ? 12 : it.level === 'warn' ? 6 : 2), 0);
  return {
    issues,
    score: Math.max(0, Math.min(100, 100 - penalty)),
    stats: { count: list.length, total, scenes, avg: Number(avg.toFixed(1)) }
  };
}
