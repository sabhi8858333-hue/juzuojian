/**
 * 「关于本作品」：评委打开 app 前 60 秒该看到的自我介绍。
 *
 * 内容顺序按"最想被记住的放最前"：定位一句话 → 政策背景 →
 * 职教定位与就业价值 → 三条核心创新点（传统做法 → 本作品做法 → 价值）→
 * 技术指标摘要（可展开完整报告）→ 竞品对比 → 知识产权 → 开发者。
 *
 * 本模块不新增任何样式类，弹窗内只用现有 .btn / .small / .muted
 * 与行内样式；表格外套 overflow-x:auto，窄屏不出横向破版。
 */
import { state, saveScript, saveStoryboard, savePolishDoc, saveAnnotation, saveMaterial } from './store.js';
import { openModal, confirmDialog, esc, copyText, download, toast } from './ui.js';
import { METRICS_SNAPSHOT, buildMetricsReport, metricsToMarkdown } from './metrics.js';
import { localAnnotate } from './annotate.js';
import { all as dbAll, del as dbDel } from './db.js';

/** 竞品对比：4 行（维度 / 通用 AI 写作工具 / 本作品），标注对比日期 */
const COMPARE_DATE = '2026-11-19';
const COMPARE_ROWS = [
  { dim: '离线可用', generic: '部分支持 ✗', ours: '完全支持 ✓' },
  { dim: '编导教学流程', generic: '无（直接整篇生成）', ours: '五步全流程 ✓（每步可停、可改、可回退，区别于黑箱单提示直出）' },
  { dim: '交作业配套', generic: '无', ours: '三份文书 + 拍摄包 + 交稿检查 ✓' },
  { dim: '数据与费用', generic: '云端计费', ours: '本地存储，免费 ✓' }
];

/** 政策背景：只引原文并注明出处，不做发挥 */
const POLICY_QUOTES = [
  {
    src: '《"人工智能+"行动意见》（国发〔2025〕11号）',
    text: '利用人工智能辅助创作更多具有中华文化元素和标识的文化内容'
  },
  {
    src: '"十五五"规划纲要',
    text: '发展数字动漫、沉浸式展演、线上演播、短视频、微短剧等新型文化业态'
  }
];

/** 职教定位与就业价值：4 条，只写机制与已有功能，不写未发生的数字与承诺 */
const VOCED_ITEMS = [
  {
    tag: '职业岗位导向',
    text: '面向影视编导职业岗位，把剧组与短视频团队的剧本工作流前置到课堂，在校练成岗位能力'
  },
  {
    tag: '就业带动',
    text: '帮助编导专业学生与中小短剧团队降低剧本创作门槛，服务短视频、微短剧等新型文化业态（"十五五"规划纲要）的创作与灵活就业'
  },
  {
    tag: '产教融合',
    text: '内置作业 / 期末 / 毕业设计 / 命题创作 / 比赛五类用途场景，映射艺术职业学院编导教学全流程，可作为编导创作实训平台'
  },
  {
    tag: '地方文化数字化',
    text: '支持闽剧、南音等地方戏曲题材的剧本创作，用 AI 降低地方文化内容创作门槛'
  },
  {
    tag: '可解释的提示词工程教学',
    text: '技能包系统=可解释的提示词工程教学：模型之上是方法论（七个编剧技能包，把专业编剧方法写成看得见的规则），方法论之下是素材（112 张创作卡）——三层知识体系，学生换技能、看规则、对比产出，直观理解"给 AI 装对技能"；大师方法论库=创作知识的可解释内化——模型之上是方法论，方法论背后是大师'
  },
  {
    tag: '导演视觉风格库',
    text: '导演视觉风格库=镜头语言的六维拆解教学：把导演的镜头语言拆成焦段 / 画幅 / 构图 / 光线 / 色彩 / 运镜六个维度，逐维写成可直粘的提示词——风格=可拆解、可分析、可复现，学生选一个风格就能看到六维摘要与反面清单（手法为视觉特征描述，不涉具体作品）'
  }
];

/** 技术指标摘要表：静态快照 + 本机运行时，两段拼一页 */
function metricsTableHtml() {
  const S = METRICS_SNAPSHOT;
  const r = buildMetricsReport(state).runtime;
  const row = (k, v) =>
    `<tr><td style="padding:5px 10px;border-bottom:1px solid var(--line,#e8e2d9);white-space:nowrap;color:var(--ink-2)">${esc(k)}</td>` +
    `<td style="padding:5px 10px;border-bottom:1px solid var(--line,#e8e2d9)">${esc(v)}</td></tr>`;
  return `
    <div style="overflow-x:auto;border:1px solid var(--line,#e8e2d9);border-radius:10px">
      <table style="border-collapse:collapse;width:100%;font-size:12px">
        <thead><tr>
          <th colspan="2" style="text-align:left;padding:7px 10px;background:var(--paper-2);font-size:11.5px;color:var(--ink-3);font-weight:600">静态指标（版本快照，统计日期 ${esc(S.statDate)}）</th>
        </tr></thead>
        <tbody>
          ${row('源代码规模', `${S.sourceLines} 行 / ${S.sourceFiles} 个文件`)}
          ${row('功能页面数', `${S.viewCount} 个`)}
          ${row('测试体系', `${S.suiteCount} 套 · unit ${S.unitCases} 例 · e2e ${S.e2eCases} 例`)}
        </tbody>
        <thead><tr>
          <th colspan="2" style="text-align:left;padding:7px 10px;background:var(--paper-2);font-size:11.5px;color:var(--ink-3);font-weight:600">本机运行时（只读本机数据）</th>
        </tr></thead>
        <tbody>
          ${row('剧本', `${r.scriptCount} 部 · 正文 ${r.scriptChars} 字`)}
          ${row('润色稿 / 分镜表 / 素材', `${r.polishCount} / ${r.storyboardCount} / ${r.materialCount}`)}
        </tbody>
      </table>
    </div>`;
}

function competitorTableHtml() {
  const head = ['维度', '通用 AI 写作工具', '本作品'];
  return `
    <div style="overflow-x:auto;border:1px solid var(--line,#e8e2d9);border-radius:10px">
      <table style="border-collapse:collapse;width:100%;font-size:12px">
        <thead><tr>${head.map(h =>
          `<th style="text-align:left;padding:7px 10px;background:var(--paper-2);font-size:11.5px;color:var(--ink-3);font-weight:600">${esc(h)}</th>`).join('')}</tr></thead>
        <tbody>${COMPARE_ROWS.map(rw =>
          `<tr><td style="padding:6px 10px;border-bottom:1px solid var(--line,#e8e2d9);white-space:nowrap;color:var(--ink-2)">${esc(rw.dim)}</td>` +
          `<td style="padding:6px 10px;border-bottom:1px solid var(--line,#e8e2d9)">${esc(rw.generic)}</td>` +
          `<td style="padding:6px 10px;border-bottom:1px solid var(--line,#e8e2d9)">${esc(rw.ours)}</td></tr>`).join('')}
        </tbody>
      </table>
    </div>
    <div class="small muted" style="margin-top:6px">对比日期 ${COMPARE_DATE}，按公开功能与计费方式逐项核对。</div>`;
}

function section(title, inner) {
  return `<div style="margin-top:18px">
    <div style="font-size:13px;font-weight:700;color:var(--ink-1);margin-bottom:8px">${esc(title)}</div>
    ${inner}
  </div>`;
}

/** 职教定位与就业价值段：编号圆点 + 一条一行，样式与核心创新点同族 */
function vocedHtml() {
  return VOCED_ITEMS.map((it, i) => `
    <div style="display:flex;gap:10px;margin-bottom:8px">
      <div style="flex:none;width:20px;height:20px;border-radius:50%;background:var(--accent,#a8402c);color:#fff;font-size:11px;display:flex;align-items:center;justify-content:center;margin-top:2px">${i + 1}</div>
      <div style="font-size:12.5px;line-height:1.8;color:var(--ink-2)"><b>${esc(it.tag)}</b>：${esc(it.text)}</div>
    </div>`).join('');
}

/** 「安装到手机」引导：一行说明 + 安卓/iOS 各一行。纯文案，不做 beforeinstallprompt 拦截。 */
function installGuideHtml() {
  return `<div style="font-size:12.5px;line-height:1.9;color:var(--ink-2)">
    手机浏览器打开本项目地址 → 分享/菜单 → <b>「添加到主屏幕」</b> → 全屏离线使用。
    <div class="muted" style="margin-top:6px">安卓 Chrome：右上角 ⋮ 菜单 → 安装应用 / 添加到主屏幕</div>
    <div class="muted">iOS Safari：底部分享按钮 → 添加到主屏幕（微信里打开不行，先用 Safari）</div>
  </div>`;
}

function innovationHtml() {  const S = METRICS_SNAPSHOT;
  const items = [
    {
      old: 'AI 写作工具依赖联网与云端账号',
      ours: '本地优先架构，离线自动兜底到内置模板，数据不出本机',
      value: '课堂/无网环境全程可用'
    },
    {
      old: '通用 AI 直接生成整篇文本',
      ours: '面向编导教学流程的分步工作流（生成→续写→润色→批注→分镜→文书），每步可编辑可回退',
      value: '学生保持创作主导权，AI 是协作不是替代'
    },
    {
      old: '作品质量无客观证据',
      ours: `${S.suiteCount} 个自动化测试套件 + ${S.unitCases} 单元 + ${S.e2eCases} 端到端用例 + 一键技术指标报告`,
      value: '每一项声称都可复核'
    }
  ];
  return items.map((it, i) => `
    <div style="display:flex;gap:10px;margin-bottom:10px">
      <div style="flex:none;width:22px;height:22px;border-radius:50%;background:var(--accent,#a8402c);color:#fff;font-size:12px;display:flex;align-items:center;justify-content:center;margin-top:2px">${i + 1}</div>
      <div style="font-size:12.5px;line-height:1.85;color:var(--ink-2)">
        <b>传统：</b>${esc(it.old)}<br>
        <b>本作品：</b>${esc(it.ours)}<br>
        <b>价值：</b>${esc(it.value)}
      </div>
    </div>`).join('');
}

/** 完整技术指标报告弹窗：与设置页「生成技术指标报告」同一套渲染逻辑 */
export async function openMetricsModal() {
  // AI 调用次数来自服务端本机记账；拿不到（离线/分享版）不影响其余指标
  let usage = null;
  try {
    const r = await fetch('/api/usage', { cache: 'no-store' });
    if (r.ok) {
      const u = await r.json();
      const sum = f => ((u.recent || []).reduce((a, d) => a + (d[f] || 0), 0));
      usage = { aiCalls: sum('chatCalls'), imageCalls: sum('imageCalls'), ttsCalls: sum('ttsCalls'), animCalls: sum('animCalls') };
    }
  } catch { /* 离线就算了 */ }
  const md = metricsToMarkdown(buildMetricsReport(state, usage));
  const d = new Date();
  const p = n => String(n).padStart(2, '0');
  const stamp = `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}`;
  openModal({
    title: '作品技术指标报告',
    width: 680,
    body: `<pre class="mono" id="metricsMd" style="white-space:pre-wrap;font-size:12px;line-height:1.7;max-height:55vh;overflow:auto;background:var(--paper-2);border-radius:9px;padding:14px">${esc(md)}</pre>`,
    footer: `<button class="btn" id="btnMetricsCopy">复制</button>
      <button class="btn btn-primary" id="btnMetricsDownload">下载 .md</button>
      <button class="btn" data-close>关闭</button>`,
    onMount: mask => {
      mask.querySelector('#btnMetricsCopy').addEventListener('click', () => copyText(md));
      mask.querySelector('#btnMetricsDownload').addEventListener('click', () =>
        download(`剧作间技术指标报告-${stamp}.md`, md, 'text/markdown;charset=utf-8'));
    }
  });
}

/** 「关于本作品」主弹窗：openModal width 760，全中文 */
export function openAbout() {
  const S = METRICS_SNAPSHOT;
  openModal({
    title: '关于本作品',
    width: 760,
    body: `
      <div>
        <div style="font-size:17px;font-weight:700;color:var(--ink-1)">剧作间本地剧本工作台 V${esc(S.version)}</div>
        <div class="small" style="margin-top:6px;line-height:1.8;color:var(--ink-2)">
          面向影视编导人才培养的 AI 剧本创作工作台——<b>本地优先 · 离线可用 · 人机协同</b>
        </div>
      </div>

      ${section('政策背景', `<div style="font-size:12.5px;line-height:1.9;color:var(--ink-2)">
        ${POLICY_QUOTES.map(q => `<div style="margin-bottom:8px">“${esc(q.text)}”<span class="muted">——${esc(q.src)}</span></div>`).join('')}
      </div>`)}

      ${section('职教定位与就业价值', vocedHtml())}

      ${section('核心创新点', innovationHtml())}

      ${section('技术指标摘要', `
        ${metricsTableHtml()}
        <div class="row" style="margin-top:10px">
          <button class="btn btn-sm" id="btnAboutMetrics" type="button">查看完整技术指标报告</button>
        </div>
      `)}

      ${section('竞品对比', competitorTableHtml())}

      ${section('知识产权', `<div style="font-size:12.5px;line-height:1.8;color:var(--ink-2)">
        软件著作权：<b>申请中</b>（受理号待补）。
      </div>`)}

      ${section('开发者', `<div style="font-size:12.5px;line-height:1.8;color:var(--ink-2)">
        作者：____
      </div>`)}

      ${section('安装到手机', installGuideHtml())}
    `,
    footer: `<button class="btn" data-close>关闭</button>
      <button class="btn btn-primary" id="btnDemoLoad" type="button">一键加载演示数据</button>`,
    onMount: mask => {
      mask.querySelector('#btnAboutMetrics').addEventListener('click', openMetricsModal);
      mask.querySelector('#btnDemoLoad').addEventListener('click', async () => {
        const ok = await confirmDialog({
          title: '加载演示数据',
          message: '会写入 2 部演示剧本（各 3 场正文：毕业前夜的便利店 / 榕水戏声·闽剧非遗题材）、2 份分镜表、1 份润色稿、1 份精读批注、2 条素材。'
            + '这些是演示样例，不是你的创作——只供参观体验，不要当成自己的作业提交。'
            + 'id 均为 demo- 前缀，不覆盖你已有的数据，可在设置页一键清除。',
          confirmText: '加载'
        });
        if (!ok) return;
        await loadDemoData();
        toast('演示样例已加载（非你的创作，勿当作业提交；设置页可一键清除）', 'ok');
      });
    }
  });
}

/* ============================================================
 * 演示模式
 * 给评委"打开就有东西看"的一套示范数据。全部 id 以 demo- 前缀，
 * 加载只新增不覆盖；清除时按前缀删，用户自己的数据绝不碰。
 * ============================================================ */

const DEMO_TITLE = '毕业前夜的便利店';

/** 演示剧本正文：3 场，每场 400-600 字，真台词真动作 */
const DEMO_SCENES = [
  `场1 内景 便利店 夜

深夜的便利店亮得像一块浮在黑街上的屏幕。林晓站在收银台后补货，动作熟练：关东煮汤池只剩最后一串萝卜，她把价签翻过去，压在汤勺底下。玻璃门“叮”地一响，陈卓拖着行李箱进来，箱轮上还缠着宿舍的封条胶带。

陈卓：（拿起饭团又放下）散伙饭散到十二点，全宿舍就我惦记着你这儿。
林晓：惦记我，还是惦记关东煮？
陈卓：都有。（举起手机晃了晃）你上一条朋友圈还停在三天前，“明天见”三个字，配图是工牌。
林晓：（把萝卜捞进纸杯）入职通知还没下来，工牌先做了，不行吗？
陈卓：行。（顿了顿）上海那边，几号报到？
林晓：（汤勺在池边磕了两下）……报到那天你就知道了。

陈卓没再问。他剥开饭团，看见收银台底下压着一沓没拆的快递，最上面那份的寄件地址是学校就业指导中心。便利店的冷柜嗡嗡地响，把两个人之间的沉默盖了过去。林晓把纸杯推过去，杯里只有那一串萝卜。

林晓：最后一串，给你的。毕业快乐。
陈卓：（接过来，没吃）你根本没拿到 offer，对吧。`,

  `场2 内景 便利店 夜（凌晨）

凌晨两点，店长进店盘库存，手里的平板敲得噼啪响。

店长：排班到十二点，你怎么还没走？
林晓：走之前把这批临期酸奶清一清，不然明天损耗算我头上。
店长：（看她一眼）你上个月的损耗已经算过一次了。……听说你毕业了？去哪高就？
林晓：上海，一家影视公司，做后期。
店长：（点头，在平板上划了一笔）好地方。那你这一班，是我招的最后一班大学生了。（把平板递给她）签字吧，离职单我给你办了，下周一就不用来了。

林晓接过平板，指尖停在“离职原因”那一栏。下拉框里她选了“个人发展”。签完，店长从冷柜拿出两瓶临期酸奶塞给她。

店长：拿去。别多想，损耗反正要算的。
林晓：（抱着酸奶）店长，其实我——
店长：（摆手打断）我十八岁的时候也吹过一个牛。后来那个牛没实现，日子照样过下去了。（走到门口，回头）钥匙放老地方。

门上的铃铛响了一声。林晓站在空下来的店里，把两瓶酸奶放进自己的背包，又拿出来，摆回货架上，把日期朝外摆正。做完这一切，她才允许自己在收银台后面坐下来，把脸埋进臂弯里——只埋了十秒钟，就抬起头，把“营业中”的灯牌翻成“暂时离开”。`,

  `场3 外景 便利店门口 黎明

天色从黑往灰里褪。林晓拖着一只小行李箱出来，把卷帘门拉到一半，卡住了。她踹了一脚，门纹丝不动。

陈卓：（从马路对面小跑过来）我就说嘛，你肯定在这。
林晓：你怎么没回去睡？
陈卓：高铁是早上七点的。（喘着气，指卷帘门）你这是……把店关了？
林晓：离职了。今天办完的。（顿）上海那事，黄了。
陈卓：（安静了两秒）那朋友圈那条……
林晓：攒着的。等真的成了再发。（低头拽卷帘门）这破门，钥匙都要交了还卡我。

陈卓蹲下来，从卷帘门底下的缝里往里看，伸手进去够卡住的导轨，够不着，就从背包里摸出一把宿舍柜子的钥匙，别进缝里撬。门“哐”一声落到底。

林晓：（愣住）你哪来的钥匙？
陈卓：破产版万能钥匙。（把钥匙扔进旁边的垃圾桶）走，我送你去车站。七点的票，改签到哪都行。
林晓：去哪都行？
陈卓：去你朋友圈真正停更的地方。（拉开行李箱拉杆）或者，先去吃个早饭。你要请客——最后一串萝卜是你送我的，人情记你账上了。

两个人往街口走。身后，便利店的招牌灯熄了，天亮的部分越来越大。林晓的手机在兜里震了一下，她摸出来看了一眼，是就业指导中心的群发：“六月岗位汇总（更新）”。她没有点开，把手机塞回兜里，快走两步，跟上了陈卓。`
];

const DEMO_OUTLINE = [
  '激励事件：毕业前夜最后一班，陈卓一句“你根本没拿到 offer”戳破林晓攒了三天的朋友圈。',
  '中点：办完离职手续，她对店长重复了那句谎话，又在空下来的店里独自承认了它。',
  '结尾：卷帘门落锁，两人在黎明走向车站——去向没有答案的地方，先吃早饭。'
];

const DEMO_CHARACTERS =
  '林晓（22，便利店店员/应届生）：把“去上海上班”说成了事实，工牌是提前做的。想要：在所有人面前体面地毕业。真正需要：承认还没着落也没关系。\n' +
  '陈卓（22，同学）：散伙饭散了还惦记便利店的人。想要：把她接走。真正需要：让她知道有人不问也能等。\n' +
  '店长（40 多）：只出现一场的人，说了这部戏里最像道理又不是道理的一句话。';

/** 分镜表：基于第 1 场拆 7 镜，字段与分镜表页一致 */
const DEMO_SHOTS = [
  { no: 1, scene: '场1', size: '全景', camera: '固定', visual: '深夜便利店全貌，整条街只有它在发光（定场）', line: '', sound: '环境：冷柜低鸣', transition: '切', dur: 4, note: '定场镜头' },
  { no: 2, scene: '场1', size: '中近景', camera: '固定', visual: '林晓补货，把最后一串萝卜的价签翻过去压在汤勺底下', line: '', sound: '', transition: '切', dur: 3, note: '动作' },
  { no: 3, scene: '场1', size: '全景', camera: '摇', visual: '玻璃门“叮”一声，陈卓拖着缠封条胶带的行李箱进店', line: '', sound: '门铃', transition: '切', dur: 4, note: '空镜转场' },
  { no: 4, scene: '场1', size: '中近景', camera: '固定', visual: '陈卓（拿起饭团又放下）', line: '散伙饭散到十二点，全宿舍就我惦记着你这儿。', sound: '', transition: '切', dur: 4, note: '对白' },
  { no: 5, scene: '场1', size: '近景', camera: '固定', visual: '林晓（把萝卜捞进纸杯）', line: '入职通知还没下来，工牌先做了，不行吗？', sound: '', transition: '切', dur: 4, note: '对白' },
  { no: 6, scene: '场1', size: '特写', camera: '推近', visual: '林晓把纸杯推过去，杯里只有那一串萝卜', line: '最后一串，给你的。毕业快乐。', sound: '', transition: '切', dur: 3, note: '情绪点' },
  { no: 7, scene: '场1', size: '特写', camera: '推近', visual: '陈卓接过来，没吃，抬眼看她', line: '你根本没拿到 offer，对吧。', sound: '冷柜嗡嗡声放大', transition: '黑场', dur: 3, note: '情绪点' }
];

/** 润色稿：去 AI 味前后对照，2 块，全部已采纳 */
const DEMO_POLISH_BLOCKS = [
  {
    original: '在城市的喧嚣渐渐归于沉寂的深夜，一家便利店如同孤岛般矗立在街道的转角，散发着温暖而明亮的光芒。林晓，这位即将毕业的年轻女孩，正在认真地整理着货架上的商品，她的眼神中透露出一丝对未来的迷茫与期待。',
    revised: '深夜的便利店亮得像一块浮在黑街上的屏幕。林晓在收银台后补货，关东煮汤池只剩最后一串萝卜，她把价签翻过去，压在汤勺底下。',
    status: 'done'
  },
  {
    original: '此时，陈卓拖着行李箱走了进来，打破了深夜的宁静。两位老朋友之间的对话看似平常，却暗藏着汹涌的情感暗流，毕业的喜悦与离别的伤感交织在一起，构成了这个夜晚独特的底色。',
    revised: '玻璃门“叮”地一响，陈卓拖着行李箱进来，箱轮上还缠着宿舍的封条胶带。\n陈卓：散伙饭散到十二点，全宿舍就我惦记着你这儿。',
    status: 'done'
  }
];

/** 素材 2 条：字段与素材库 preset 对齐（cat/name/body/tags/source/presetId） */
const DEMO_MATERIALS = [
  {
    id: 'demo-mat-1',
    cat: '人物',
    name: '林晓 · 毕业前夜的便利店（演示）',
    body: '想要：在所有人面前体面地毕业。\n真正需要：承认还没着落也没关系。\n相信的谎言：朋友圈那条“明天见”发出去，事情就成了一半。',
    tags: ['演示', '人物三层', '毕业'],
    source: '',
    presetId: ''
  },
  {
    id: 'demo-mat-2',
    cat: '场景',
    name: '深夜便利店 · 唯一亮着灯的空间（演示）',
    body: '整条街只有它在发光，玻璃门一响就是有人来了。冷柜的嗡嗡声负责盖住沉默；关东煮汤池里的最后一串萝卜，是这场戏最贵的东西。',
    tags: ['演示', '场景', '夜戏'],
    source: '',
    presetId: ''
  }
];

/* ============================================================
 * 第二部演示剧本：闽剧非遗传承题材。
 * 背景事实均按公开资料核对（福建省文旅厅、中国非遗网、福州市政府网，2026-11 查证）：
 * 闽剧又称福州戏，现存唯一用福州方言演唱、念白的剧种，2006 年列入
 * 第一批国家级非遗名录；源流有儒林戏、江湖戏、平讲戏；唱腔分逗腔、
 * 洋歌、江湖、小调四类；曲牌如【泪透】；后台帮腔行话叫"掏岭"；
 * 特色乐器有椰胡、逗管、双清、月琴；郑奕奏有"福建梅兰芳"之称（北梅南郑）；
 * 代表剧目如《紫玉钗》《炼印》。人名地名（郑桐轩、林小满、榕水戏声）
 * 为虚构，剧中历史事实只用查证过的，不编造。
 * ============================================================ */

const DEMO2_TITLE = '榕水戏声';

/** 演示剧本正文：3 场，每场 400-600 字，真台词真动作 */
const DEMO2_SCENES = [
  `场1 内景 旧戏院排练厅 日

排练厅在旧戏院二楼，木地板踩上去咯吱作响。墙上挂着一把椰胡，琴筒面板磨得发亮。郑桐轩坐在长条凳上，手边压着一摞手抄曲本，纸页卷了边。林小满把手机架在三角架上，屏幕正对着他。

林小满：依伯，还是昨天那段。今天我横着拍，能拍到您的手。

郑桐轩：（不抬头，调弦）拍可以。唱【泪透】的时候手不许乱动，情绪都在手指上。

林小满：什么是【泪透】？

郑桐轩：逗腔里的一支曲牌。逗腔是儒林戏传下来的，典雅，婉转，唱到苦处，一个字能拖出三层意思。（顿）你们剪视频，一刀下去三秒，这三层就全没了。

林小满：（笑）那我把这三秒留给您。

郑桐轩起调。林小满举着手机慢慢推近。他唱得不快，咬字沉，尾音往上挑。唱到一半，他忽然停了。

郑桐轩：停。你这镜头挪了，刚才那句白唱了。（把曲本翻过一页）再来。戏台上没有“差不多”，镜头里也没有。

林小满：（把手机挪回原位）依伯，您比我们系主任还严。

郑桐轩：台上严是规矩。二〇〇六年，闽剧进了第一批国家级非遗名录。名录是名录，戏要有人唱才算数。（拿起椰胡）来，这遍我看你拍。`,

  `场2 内景 旧戏院排练厅 夜

排练厅只剩一盏顶灯。林小满把白天剪的十五秒放给郑桐轩看：开头三秒就是他唱腔的高音，配了字幕和鼓点。视频底下，机器自动识别的标签写着——洋歌，明快。

郑桐轩：（看完，把手机推回去）这不是洋歌。

林小满：机器标的，准确率百分之九十八。

郑桐轩：（不接话，起调）你听这句。（唱，一字一顿，尾音拖出三层转折）这是逗腔，儒林戏传下来的底子，唱到苦处，字要往回咽。再听。（换腔，节奏忽然变平顺）这才是洋歌，市井里唱的，像说话。

林小满：（举着手机录音，愣住）……跟标签那个，是同一个调门。

郑桐轩：所以机器认错，也认得理直气壮；人耳朵得自己校。你剪掉的那段，是《紫玉钗》里的：台上人唱，后台人和，行话叫“掏岭”，逗腔唱到苦处，全靠帮腔一层层往上托。你只要了最亮的三秒，托着它的东西，全丢了。

林小满：（删掉标签，重新打字）闽剧，又叫福州戏，福州话唱的，逗腔，整段四分半，一个字不剪。（抬头）那我每周发一个门类——逗腔、洋歌、江湖、小调，观众对着听，机器认错的，人一遍就听出来。

郑桐轩：（把抽出的那页按在曲本上）先学会听，再教机器。《紫玉钗》当年就是郑奕奏唱红的，人家叫他“福建梅兰芳”，四大名旦之一。他唱到这一段，一句都没快过。（顿）明天带机器来，把整段唱完的都拍下。慢就慢。`,

  `场3 外景 戏院门口 黄昏

戏院门口挂着新洗的横幅。郑桐轩穿着褂子从侧门出来，林小满追上去，手机还亮着。

林小满：依伯，昨天那段完整的【泪透】，一夜播放破了两万。最热的一条评论说：原来福州话这么好听。

郑桐轩：（站住）两万。我在这唱了六十年，台下坐满过，也空过。

林小满：所以我改了账号名，就叫“榕水戏声”。以后每周发一段完整的唱腔，字幕用福州话原词，普通话注释放在下面。您教一段，我拍一段。

郑桐轩：（看着横幅）字幕别改我的字。曲本上怎么写，就怎么上。

林小满：一个字不动。

郑桐轩：（把椰胡的布袋递给她）下周教《炼印》里那一段。你先看曲本，看完讲给我听——年轻人为什么要看四百年的老戏。讲得好，我就让你拍。

林小满：（接过布袋，掂了掂）依伯，这算收我为徒吗？

郑桐轩：算收你一台机器。戏班不缺徒弟，缺把戏唱给外人听的人。（往巷口走）走了，天黑前还得吊嗓。

林小满举起手机，拍下他走进巷口的背影。巷口的路灯次第亮起来，把他的影子拉得很长。横幅被风掀起一角，又落下去。她按下停止键，把这一段标好文件名：榕水戏声，第一课，完整版。`
];

const DEMO2_OUTLINE = [
  '激励事件：林小满把十五秒高光剪出去，评论区第一次有人问“这是什么戏”，也第一次被依伯按了暂停。',
  '中点：被剪掉的“掏岭”帮腔补回整段，两万人第一次听完了四百年的唱法。',
  '结尾：账号改名“榕水戏声”，椰胡装进布袋交到学生手里——戏是老的，看戏的眼睛是新的。'
];

const DEMO2_CHARACTERS =
  '郑桐轩（78，闽剧老艺人）：唱了六十年，手抄曲本的纸边比人还旧。想要：整段唱腔原样传下去。真正需要：承认传下去的路可以换一条，戏不能换。\n' +
  '林小满（20，职业学院新媒体专业学生）：拍短视频是好手，一开始只想截高光。想要：把闽剧拍成爆款。真正需要：先学会把一段唱完整听完。';

/** 分镜表：基于第 1 场拆 7 镜，字段与分镜表页一致 */
const DEMO2_SHOTS = [
  { no: 1, scene: '场1', size: '全景', camera: '摇', visual: '旧戏院二楼排练厅全貌，墙上一把椰胡，长凳上坐着老艺人（定场）', line: '', sound: '木地板咯吱声', transition: '切', dur: 4, note: '定场镜头' },
  { no: 2, scene: '场1', size: '特写', camera: '固定', visual: '手抄曲本纸页卷边，郑桐轩调弦的手压在页上', line: '', sound: '', transition: '切', dur: 3, note: '道具叙事' },
  { no: 3, scene: '场1', size: '中近景', camera: '固定', visual: '林小满（举起手机）', line: '依伯，还是昨天那段。今天我横着拍，能拍到您的手。', sound: '', transition: '切', dur: 4, note: '对白' },
  { no: 4, scene: '场1', size: '近景', camera: '固定', visual: '郑桐轩（不抬头，调弦）', line: '拍可以。唱【泪透】的时候手不许乱动，情绪都在手指上。', sound: '', transition: '切', dur: 4, note: '对白' },
  { no: 5, scene: '场1', size: '中近景', camera: '固定', visual: '林小满（笑）', line: '什么是【泪透】？', sound: '', transition: '切', dur: 2, note: '对白' },
  { no: 6, scene: '场1', size: '近景', camera: '推近', visual: '郑桐轩把曲本翻过一页，抬眼看她', line: '逗腔里的一支曲牌。逗腔是儒林戏传下来的，典雅，婉转，唱到苦处，一个字能拖出三层意思。', sound: '', transition: '切', dur: 5, note: '专业细节' },
  { no: 7, scene: '场1', size: '全景', camera: '推近', visual: '郑桐轩起调开唱，林小满举着手机慢慢推近', line: '', sound: '唱腔起', transition: '黑场', dur: 4, note: '情绪点' }
];

/**
 * 组装演示数据（纯函数，方便单测聚合断言）：
 * 返回两部演示剧本的数据包。每包必有 script 与 storyboard；
 * 第一部（毕业前夜的便利店）另带润色稿、精读批注、2 条素材。
 * 批注用 localAnnotate 对三场正文做一次真实结构体检，保证打开就是真的体检样式。
 */
export function buildDemoData(now = Date.now()) {
  const fullText = DEMO_SCENES.join('\n\n');
  const script = {
    id: 'demo-script-1',
    title: DEMO_TITLE + '（演示）',
    type: '5分钟短片',
    genres: ['毕业'],
    logline: '毕业前夜，便利店店员林晓守着一句没兑现的“明天入职”，被同学戳破、被店长放过，最后在黎明的卷帘门前决定先去吃早饭。',
    characters: DEMO_CHARACTERS,
    conflict: '林晓想维持“已经上岸”的样子 vs 谎话只需要一个人当真，就会塌。',
    ending: '卷帘门落锁，两人走向车站，群发的招聘短信被按回兜里。',
    style: '写实克制',
    outline: DEMO_OUTLINE,
    outlineRaw: '',
    episodes: DEMO_SCENES.map((content, i) => ({
      id: 'demo-ep-' + (i + 1),
      title: '第' + (i + 1) + '场',
      content,
      createdAt: now,
      updatedAt: now
    })),
    createdAt: now,
    updatedAt: now
  };
  const storyboard = {
    id: 'demo-sb-1',
    title: DEMO_TITLE + ' · 第 1 场分镜（演示）',
    shots: DEMO_SHOTS.map(s => ({ ...s })),
    total: DEMO_SHOTS.reduce((sum, s) => sum + (Number(s.dur) || 0), 0),
    wps: 4.5,
    sourceText: DEMO_SCENES[0],
    createdAt: now,
    updatedAt: now
  };
  const polishDoc = {
    id: 'demo-polish-1',
    title: '去 AI 味对照 · 便利店开场（演示）',
    sourceText: DEMO_POLISH_BLOCKS.map(b => b.original).join('\n\n'),
    blocks: DEMO_POLISH_BLOCKS.map(b => ({ ...b })),
    directions: ['去AI味'],
    strength: '中',
    createdAt: now,
    updatedAt: now
  };
  const annotation = {
    id: 'demo-anno-1',
    title: DEMO_TITLE + ' · 结构体检（演示）',
    sourceText: fullText,
    sourceScriptId: 'demo-script-1',
    data: localAnnotate(fullText),
    offline: true,
    createdAt: now,
    updatedAt: now
  };
  const materials = DEMO_MATERIALS.map(m => ({ ...m, createdAt: now, updatedAt: now }));
  const bundle1 = { script, storyboard, polishDoc, annotation, materials };

  const fullText2 = DEMO2_SCENES.join('\n\n');
  const script2 = {
    id: 'demo-script-2',
    title: DEMO2_TITLE + '（演示）',
    type: '5分钟短片',
    genres: ['非遗', '闽剧'],
    logline: '福州旧戏院里，新媒体专业的学生林小满想用十五秒短视频救闽剧的场子，唱了六十年戏的老艺人郑桐轩只肯给整段——两代人把“传下去”三个字拆开重缝。',
    characters: DEMO2_CHARACTERS,
    conflict: '老艺人要整段唱腔原样传下去 vs 短视频只需要三秒高光——门外的人只能先从三秒进来。',
    ending: '账号改名“榕水戏声”，整段唱腔一字不动地发出去；老艺人把椰胡装进布袋交给学生，收下的是一台会把戏唱给外人听的机器。',
    style: '写实 · 带方言温度',
    outline: DEMO2_OUTLINE,
    outlineRaw: '',
    episodes: DEMO2_SCENES.map((content, i) => ({
      id: 'demo-ep-2-' + (i + 1),
      title: '第' + (i + 1) + '场',
      content,
      createdAt: now,
      updatedAt: now
    })),
    createdAt: now,
    updatedAt: now
  };
  const storyboard2 = {
    id: 'demo-sb-2',
    title: DEMO2_TITLE + ' · 第 1 场分镜（演示）',
    shots: DEMO2_SHOTS.map(s => ({ ...s })),
    total: DEMO2_SHOTS.reduce((sum, s) => sum + (Number(s.dur) || 0), 0),
    wps: 4.5,
    sourceText: DEMO2_SCENES[0],
    createdAt: now,
    updatedAt: now
  };
  const bundle2 = { script: script2, storyboard: storyboard2 };

  return [bundle1, bundle2];
}

/** 批量写入演示数据（只新增，id 冲突时等价于无操作覆盖同一条演示记录） */
export async function loadDemoData() {
  const bundles = buildDemoData();
  for (const b of bundles) {
    await saveScript(b.script);
    await saveStoryboard(b.storyboard);
    if (b.polishDoc) await savePolishDoc(b.polishDoc);
    if (b.annotation) await saveAnnotation(b.annotation);
    for (const m of (b.materials || [])) await saveMaterial(m);
  }
  return bundles;
}

/** 演示数据所在的五张表 */
const DEMO_STORES = ['scripts', 'materials', 'polishDocs', 'storyboards', 'annotations'];

/**
 * 空状态内联「一键加载演示数据」按钮的 HTML（供批注/分镜/续写页空态复用）。
 * 演示数据已在库（scripts 里已有 demo- 前缀剧本）时返回空串——不再重复显示，
 * 防评委在关于弹窗加载过一次之后又到处看到加载入口。
 */
export function demoLoadBtnHtml() {
  if (state.scripts.some(s => String(s.id || '').startsWith('demo-'))) return '';
  return `<button class="btn btn-sm" style="color:var(--ink-3);margin-top:8px" data-demo-load type="button">一键加载演示数据</button>`;
}

/** 按 demo- 前缀清除演示数据，返回删除条数。用户数据不受影响。 */
export async function clearDemoData() {
  let n = 0;
  for (const name of DEMO_STORES) {
    const rows = await dbAll(name);
    for (const r of rows) {
      if (!String(r.id || '').startsWith('demo-')) continue;
      await dbDel(name, r.id);
      n++;
    }
  }
  // 内存 state 同步清掉，界面立刻反映
  const keep = arr => arr.filter(x => !String(x.id || '').startsWith('demo-'));
  state.scripts = keep(state.scripts);
  state.materials = keep(state.materials);
  state.polishDocs = keep(state.polishDocs);
  state.storyboards = keep(state.storyboards);
  state.annotations = keep(state.annotations);
  return n;
}
