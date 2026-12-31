/**
 * 一键加载 / 清除完整「教学示范案例（演示样本）」。
 *
 * 解决首次打开或审阅时本地 0 剧本、0 提交的问题。
 * 纪律：
 *   - 全部使用 demo_ 前缀，与用户真实创作数据隔离，一键清除不伤真实数据；
 *   - 名称和说明明确标注「教学演示样本 · 非真实学生数据」，严禁冒充真实使用记录；
 *   - 产品纯净：不出现任何比赛字样。
 */
import { state, saveScript, deleteScript } from './store.js';
import { MINTAI_ITEMS } from './mintai-kb.js';
import { importSubmissions, listTasks, listSubs, removeSub } from './creation-task.js';
import { hashWork } from './export-package.js';
import * as db from './db.js';

const TASK_KEY = 'studio:creation:tasks';

export const DEMO_IDS = {
  task: 'demo_task_nanyin',
  script: 'demo_script_nanyin',
  sub1: 'demo_sub_gutian',
  sub2: 'demo_sub_nanyin'
};

export function hasDemoData() {
  const hasScript = (state.scripts || []).some(s => String(s.id || '').startsWith('demo_'));
  const hasTask = listTasks().some(t => String(t.id || '').startsWith('demo_'));
  const hasSub = listSubs().some(s => String(s.id || '').startsWith('demo_'));
  return hasScript || hasTask || hasSub;
}

export async function loadDemoCase() {
  const nanyin = MINTAI_ITEMS.find(x => x.id === 'heri-nanyin') || MINTAI_ITEMS[0];
  const gutian = MINTAI_ITEMS.find(x => x.name && x.name.includes('古田')) || MINTAI_ITEMS[0];
  const now = Date.now();

  // 1. 写入 1 个示范教师任务（避免重复叠加）
  const taskRaw = (() => {
    try { return JSON.parse(localStorage.getItem(TASK_KEY) || '{"tasks":[]}'); } catch { return { tasks: [] }; }
  })();
  const tasks = Array.isArray(taskRaw.tasks) ? taskRaw.tasks.filter(t => t.id !== DEMO_IDS.task) : [];
  tasks.unshift({
    id: DEMO_IDS.task,
    title: '【演示样本】泉州南音·老巷馆阁三场戏',
    brief: '结合闽台非遗档案写一场空间调度戏，必须标注南音琵琶形制与「南管」两岸并称，保留 3 个版本修改说明。',
    topicId: nanyin.id,
    topicName: nanyin.name,
    minChars: 200,
    needTrace: true,
    needDeclare: true,
    dueAt: '教学实训示例',
    createdAt: now - 3600e3 * 48
  });
  try { localStorage.setItem(TASK_KEY, JSON.stringify({ tasks })); } catch { /* ignore */ }

  // 2. 写入 1 部含 3 个真实演化版本的示范剧本到 IndexedDB
  const v1Text = [
    '【老巷南音馆·夜】',
    '阿林推开木门，馆里坐着几位老人。',
    '爷爷拿着一把琵琶正在弹奏。',
    '爷爷：你回来啦，今晚来学曲吗？',
    '阿林：我只是来拿回我的手机。'
  ].join('\n');

  const v2Text = [
    '【泉州老巷南音馆·雨夜】',
    '油纸灯笼在檐下晃着，阿林收起滴水的雨伞推开木门。',
    '堂上坐着四位老乐师，陈伯横抱着南音琵琶，洞箫声刚好收在拍板上。',
    '陈伯（不抬头）：外头雨大，先擦手。',
    '阿林把手机塞回口袋，盯着那把横抱的梨形琵琶：阿伯，我台胞朋友下周来采风，想拍你们台湾那边的南管和这里的差别。'
  ].join('\n');

  const v3Text = [
    '【泉州老巷南音馆·雨夜】',
    '雨点打在蚝壳墙檐口。阿林收伞推门，木门槛发出旧响。',
    '堂上四位乐师围坐，陈伯横抱曲项琵琶，拍板刚落，洞箫余音贴着砖墙绕半圈。',
    '陈伯没急着说话，先把热茶推到桌角：外头水冷，坐下再讲。',
    '阿林站在门槛边没坐，摸出手机亮出屏幕：阿伯，台湾那边叫「南管」的社团下周过来合奏，老师让我先把乐器形制和拍位记清楚。',
    '陈伯把琵琶轻轻放回腿上，指了指琴颈：先别拍，你看清楚——古制琵琶是横抱的，不是台上竖着弹的。'
  ].join('\n');

  const versions = [
    {
      at: now - 3600e3 * 36,
      chars: v1Text.replace(/\s/g, '').length,
      text: v1Text,
      decision: '意图：先把爷孙两人在老屋碰面的矛盾摆出来。\n选择：用拿手机和学曲的对白快速入题。\n效果：人物关系出来了，但画面和声音太干。\n下一步：补上泉州雨夜声景和南音琵琶横抱的动作细节。'
    },
    {
      at: now - 3600e3 * 18,
      chars: v2Text.replace(/\s/g, '').length,
      text: v2Text,
      decision: '意图：让观众第一眼看到南音和普通乐队的区别。\n选择：加入横抱琵琶、洞箫和拍板，把「台胞朋友/南管」带进动机。\n效果：空间感立住了，但阿林的台词略直白。\n下一步：把陈伯的回应改为先递茶再点出横抱琴颈，压慢节奏。'
    },
    {
      at: now - 3600e3 * 2,
      chars: v3Text.replace(/\s/g, '').length,
      text: v3Text,
      decision: '意图：突出两岸南音/南管同源与古制形制考据。\n选择：删掉泛泛问候，让陈伯用「指琴颈」动作收尾；核对闽台文化库南音条目。\n效果：动作与信息合一，可以直接拆成近景特写。\n下一步：拆 6 个实拍镜头，拿去学校排练室试拍。'
    }
  ];

  const shots = [
    { no: 1, size: '全景', camera: '固定', picture: '蚝壳墙檐口雨水滴落，阿林收伞推开木门入画', seconds: 4, sound: '雨声、木门吱呀声', place: '南音馆门口', role: '阿林', prop: '雨伞' },
    { no: 2, size: '中景', camera: '缓推', picture: '堂上四位老乐师围坐，陈伯横抱琵琶，洞箫收音', seconds: 5, sound: '拍板轻响、洞箫余音', place: '南音馆正堂', role: '陈伯、乐师', prop: '横抱琵琶、拍板、洞箫' },
    { no: 3, size: '特写', camera: '固定', picture: '陈伯手推热茶到桌角，茶雾升起', seconds: 3, sound: '瓷杯擦过木桌声', place: '南音馆正堂', role: '陈伯', prop: '热茶杯' },
    { no: 4, size: '中近景', camera: '反打', picture: '阿林站在门槛边亮出手机记录页，眼神看向琴', seconds: 4, sound: '环境雨声、阿林台词', place: '南音馆门槛', role: '阿林', prop: '手机' },
    { no: 5, size: '近景', camera: '微俯', picture: '陈伯把琵琶轻放回腿上，手指点在曲项琴颈处', seconds: 4, sound: '陈伯台词、轻拨一弦', place: '南音馆正堂', role: '陈伯', prop: '曲项琵琶' },
    { no: 6, size: '特写', camera: '固定', picture: '横抱琵琶与一旁谱架上的工尺谱同框定格', seconds: 3, sound: '余音渐弱', place: '南音馆正堂', role: '无', prop: '工尺谱、琵琶' }
  ];

  const demoScript = {
    id: DEMO_IDS.script,
    title: '南音一夕（演示样本）',
    type: '5分钟短片',
    genres: [nanyin.domain],
    logline: '大学生阿林为接待台湾南管采风团队回到老巷南音馆，从敷衍拍照到看懂古制横抱琵琶的规矩。',
    outlineRaw: '开端：雨夜回馆拿东西，心里只想速战速决。\n转折：听见横抱琵琶与南管合奏约定，发现自己连乐器形制都没记准。\n代价：收起手机，老实坐下从记工尺谱学起。\n结尾：手势落在横抱琵琶琴颈上。',
    episodes: [
      { id: 'demo_ep_1', title: '第一场 · 泉州老巷南音馆', content: v3Text }
    ],
    versions,
    shots,
    shootList: {
      places: ['南音馆门口', '南音馆正堂', '南音馆门槛'],
      roles: ['阿林', '陈伯', '乐师'],
      props: ['雨伞', '横抱琵琶', '拍板', '洞箫', '热茶杯', '手机', '工尺谱'],
      gears: ['相机', '三脚架/稳定器', '收音设备', '补光设备', '场记板'],
      done: { 'places:0': true, 'props:1': true, 'gears:0': true },
      note: '教学演示样本：拍摄前核对横抱琵琶与工尺谱道具。'
    },
    topic: {
      id: nanyin.id,
      name: nanyin.name,
      domain: nanyin.domain,
      one: nanyin.one,
      facts: nanyin.facts.slice(0, 3),
      sources: nanyin.sources.map(s => s.t),
      citedSources: nanyin.sources.map(s => s.t)
    },
    taskId: DEMO_IDS.task,
    requirement: '教学演示样本（非真实学生数据）：展示选题→三版修改→文化防错→拆镜→提交闭环',
    createdAt: now - 3600e3 * 36,
    updatedAt: now - 3600e3 * 2
  };

  await saveScript(demoScript);

  // 写入过程快照序列供创作页和教师端绘制演化曲线
  const traceRows = versions.map((v, idx) => ({
    at: v.at,
    chars: v.chars,
    delta: idx === 0 ? v.chars : v.chars - versions[idx - 1].chars,
    gap: idx === 0 ? 0 : 3600e3 * 16,
    newSession: true
  }));
  await db.put('meta', { id: 'process-trace:' + DEMO_IDS.script, value: { scriptId: DEMO_IDS.script, rows: traceRows } });

  // 写入对应的 AI 台账演示条目（1 次改写采纳 + 1 次未采纳）
  await db.put('meta', {
    id: 'ai-ledger:demo_1',
    value: {
      id: 'ai-ledger:demo_1',
      at: now - 3600e3 * 20,
      stage: 'polish',
      stageLabel: '润色改稿',
      boundary: 'yellow',
      model: 'glm-4-flash',
      prompt: '请只针对阿林和陈伯的对话给节拍建议，不要重写整场',
      output: '建议把阿林直说「来采风」拆成先看手机、再由陈伯推茶杯慢下来，突出动作信息。',
      outChars: 38,
      scriptId: DEMO_IDS.script,
      adoption: 'partial'
    }
  });
  await db.put('meta', {
    id: 'ai-ledger:demo_2',
    value: {
      id: 'ai-ledger:demo_2',
      at: now - 3600e3 * 10,
      stage: 'shots',
      stageLabel: '拆分镜',
      boundary: 'yellow',
      model: 'glm-4-flash',
      prompt: '按 6 镜拆出门口到正堂的镜头参考',
      output: '1. 全景门口进门 2. 中景围坐 3. 特写推茶杯 ...',
      outChars: 24,
      scriptId: DEMO_IDS.script,
      adoption: 'adopted'
    }
  });

  // 3. 写入 2 份教师端示范提交
  const chars2 = v3Text.replace(/\s/g, '').length;
  const sub2Work = {
    id: DEMO_IDS.sub2,
    taskId: DEMO_IDS.task,
    scriptId: DEMO_IDS.script,
    title: '南音一夕（演示样本）',
    author: '示范学生甲（演示样本）',
    className: '编导示范班',
    topicName: nanyin.name,
    topic: demoScript.topic,
    logline: demoScript.logline,
    outlineRaw: demoScript.outlineRaw,
    taskTitle: '【演示样本】泉州南音·老巷馆阁三场戏',
    chars: chars2,
    text: v3Text,
    versions,
    shots,
    shootList: demoScript.shootList,
    evidence: {
      stats: { snapshots: 3, sessions: 3 },
      trace: traceRows,
      flags: [],
      summary: '【教学演示样本】经历 3 轮修改保存，字数由 74 字逐步演化至 ' + chars2 + ' 字。'
    },
    ledger: { calls: 2, aiDirectChars: 24, aiPartialChars: 38, aiRejectedChars: 0, humanPct: 92, aiPct: 8 },
    declaration: '人工智能使用声明（教学演示样本，非真实学生数据）\n正文 ' + chars2 + ' 字；AI 调用 2 次（润色改写采纳 1 次，拆镜参考 1 次）；学生独立完成 92% / AI 直接采用 8%。',
    at: now - 3600e3 * 2,
    score: null,
    comment: '',
    returned: false
  };

  const g1 = '【古田宗祠·夜】\n灯火点亮堂屋，年轻通讯员阿禾把抄本抱在胸口，不敢进门。';
  const g2 = '【古田宗祠·夜】\n风吹动祠堂门口的油灯。阿禾捏紧怀里的油印传单，听到里面争论的停顿，他还是跨过了门槛。';
  const g3 = '【古田宗祠·夜】\n冬风卷着碎雪擦过古田宗祠白墙。阿禾把湿透的草鞋踩在门外石阶上，深吸一口气，把贴身藏着的民情记录递向桌边油灯。';
  const sub1Work = {
    id: DEMO_IDS.sub1,
    taskId: DEMO_IDS.task,
    scriptId: 'demo_script_gutian',
    title: '古田灯影（演示样本）',
    author: '示范学生乙（演示样本）',
    className: '编导示范班',
    topicName: gutian ? gutian.name : '古田会议旧址',
    topic: gutian ? { id: gutian.id, name: gutian.name, domain: gutian.domain, one: gutian.one, facts: (gutian.facts || []).slice(0, 2), sources: (gutian.sources || []).map(s => s.t) } : null,
    logline: '冬夜送信的小通讯员在门外犹豫后，把写满村情的小本递进宗祠灯下。',
    outlineRaw: '开端：冬夜门外胆怯。\n转折：听见屋里为群众冷暖争论。\n结尾：踏过门槛把本子放到灯下。',
    taskTitle: '【演示样本】泉州南音·老巷馆阁三场戏',
    chars: g3.replace(/\s/g, '').length,
    text: g3,
    versions: [
      { at: now - 3600e3 * 72, chars: g1.replace(/\s/g, '').length, text: g1, decision: '意图：写出小人物的胆怯。\n选择：门口站定不动。\n效果：略平。' },
      { at: now - 3600e3 * 48, chars: g2.replace(/\s/g, '').length, text: g2, decision: '意图：用门外门内声音对比推进。\n选择：听见争论后进门。\n效果：动作转折清楚了。' },
      { at: now - 3600e3 * 24, chars: g3.replace(/\s/g, '').length, text: g3, decision: '意图：落实闽西冬夜与草鞋细节。\n选择：补白墙、草鞋和民情记录实物。\n效果：视觉质感达标。' }
    ],
    shots: [
      { no: 1, size: '全景', camera: '固定', picture: '古田宗祠白墙与门外石阶，风雪夜', seconds: 4, sound: '风声', place: '宗祠外阶', role: '阿禾', prop: '草鞋' },
      { no: 2, size: '特写', camera: '缓推', picture: '贴身取出的民情记录递向桌边油灯', seconds: 4, sound: '纸页沙沙声', place: '宗祠堂内', role: '阿禾', prop: '油灯、民情记录' }
    ],
    shootList: { places: ['宗祠外阶', '宗祠堂内'], roles: ['阿禾'], props: ['草鞋', '油灯', '民情记录'], gears: ['相机', '三脚架/稳定器'], done: { 'places:0': true } },
    evidence: {
      stats: { snapshots: 3, sessions: 3 },
      trace: [
        { at: now - 3600e3 * 72, chars: g1.replace(/\s/g, '').length, delta: g1.replace(/\s/g, '').length, newSession: true },
        { at: now - 3600e3 * 48, chars: g2.replace(/\s/g, '').length, delta: 24, newSession: true },
        { at: now - 3600e3 * 24, chars: g3.replace(/\s/g, '').length, delta: 16, newSession: true }
      ],
      flags: [],
      summary: '【教学演示样本】3 次独立修改，未直接粘贴 AI 正文。'
    },
    ledger: { calls: 1, aiDirectChars: 0, aiPartialChars: 0, aiRejectedChars: 42, humanPct: 100, aiPct: 0 },
    declaration: '人工智能使用声明（教学演示样本，非真实学生数据）\n学生独立完成 100% / AI 直接采用 0%（AI 润色建议 1 次未采纳）。',
    annotations: {
      0: '第 1 版仅停在门外，情绪太抽象。',
      2: '第 3 版补出草鞋和民情记录实物，动作和时代细节站住了。'
    },
    at: now - 3600e3 * 24,
    score: 91,
    comment: '【演示样本批语】改稿脉络清楚，历史空间与道具考据准确，建议拍第 2 镜时用侧逆光打亮纸页。',
    returned: false
  };

  importSubmissions({
    kind: 'juzuo-submission',
    schemaVersion: 1,
    integrity: hashWork(sub1Work),
    work: sub1Work
  });
  importSubmissions({
    kind: 'juzuo-submission',
    schemaVersion: 1,
    integrity: hashWork(sub2Work),
    work: sub2Work
  });

  return { ok: true, scriptId: DEMO_IDS.script };
}

export async function clearDemoCase() {
  // 1. 删除 demo_ 剧本
  const demoScripts = (state.scripts || []).filter(s => String(s.id || '').startsWith('demo_'));
  for (const s of demoScripts) {
    await deleteScript(s.id);
  }

  // 2. 删除 demo_ 任务
  try {
    const taskRaw = JSON.parse(localStorage.getItem(TASK_KEY) || '{"tasks":[]}');
    if (Array.isArray(taskRaw.tasks)) {
      taskRaw.tasks = taskRaw.tasks.filter(t => !String(t.id || '').startsWith('demo_'));
      localStorage.setItem(TASK_KEY, JSON.stringify(taskRaw));
    }
  } catch { /* ignore */ }

  // 3. 删除 demo_ 提交
  for (const s of listSubs()) {
    if (String(s.id || '').startsWith('demo_') || String(s.taskId || '').startsWith('demo_')) {
      removeSub(s.id);
    }
  }

  // 4. 清理演示过程快照与台账
  try {
    await db.del('meta', 'process-trace:' + DEMO_IDS.script);
    await db.del('meta', 'ai-ledger:demo_1');
    await db.del('meta', 'ai-ledger:demo_2');
  } catch { /* ignore */ }

  return { ok: true };
}
