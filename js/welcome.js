/**
 * 网页版的第一次见面，以及随时能翻开的「使用说明」。
 *
 * 分享出去以后，对方打开的是一个没有任何数据的空白工作台，
 * 而且 AI 功能要他自己去申请 Key。这些事如果不说清楚，
 * 他会以为"打不开/坏了"。所以第一次进来先说三句话。
 */
import { openModal } from './ui.js';
import { getMeta, setMeta } from './store.js';
import { navigate } from './router.js';
import { canInstall, promptInstall, isStandalone } from './pwa.js';
import { isStaticHost } from './ai.js';

/** 只有在真正的在线地址上才自动弹欢迎；本机 127.0.0.1 不打扰 */
export function isShared() {
  return !/^(localhost|127\.0\.0\.1|\[::1\])$/i.test(location.hostname);
}

export async function maybeShowWelcome() {
  if (!isShared()) return false;
  // 直接打开某个功能页（#/polish、#/read…）时不弹欢迎页：
  // 人是带着目的来的，盖一层弹窗只会挡住他正要用的东西。
  const h = String(location.hash || '');
  if (h && h !== '#/' && h !== '#/home') return false;
  try {
    if (await getMeta('welcomeSeen')) return false;
  } catch { /* 读不到就照样弹一次 */ }
  setTimeout(() => openWelcome(), 800);
  return true;
}

/**
 * R1 改版（2026-11-22，测试用户反馈：入门字太多、看不动）：
 * 三步向导，每屏一句话 + 一个主按钮。看完不用记任何东西就能开始。
 * R2 配套：全程不出现「Key」「API」术语，改成「选择你想用的 AI」。
 */
export function openWelcome() {
  setMeta('welcomeSeen', Date.now()).catch(() => {});
  const steps = [
    {
      big: '写剧本的活，这一站全包了。',
      sub: '从一句话故事，到分镜、字幕、调色。',
      btn: '带我开始',
      next: 1
    },
    {
      big: '你的剧本只存在这台设备上。',
      sub: '没有账号、不上传。清缓存前，去「设置」点一下导出备份，稿子就不会丢。',
      btn: '记住了，下一步',
      next: 2
    },
    {
      big: '想让 AI 帮你写？现在就能直接用。',
      sub: isStaticHost()
        ? '断网、零配置也能直接用：内置本地离线规则润色、拆镜与 100 条福建题材库；想要接入在线大模型，点右上角按钮填自己的模型 Key 即可。'
        : '什么都不用注册、不用懂任何技术名词：直接点「生成」就能写，每天有 20 次免费体验（教室码每天 300 次）。想要不限量，再花两分钟弄一把自己的钥匙——跟着页面提示点就行。',
      btn: '直接开始写',
      next: -1, // -1 = 零配置默认路径：主按钮直接关掉去写，弄 Key 降级为可选项
      skip: '先随便看看'
    }
  ];
  let i = 0;
  const modalBody = () => {    const s = steps[i];
    return `
      <div class="welcome-lead" style="border-bottom:none;padding-bottom:4px;margin-bottom:8px;text-align:center">
        <div style="font-size:19px;font-weight:700;color:var(--ink);line-height:1.5">${s.big}</div>
        <p style="margin:10px 0 0;font-size:14.5px;line-height:1.9">${s.sub}</p>
      </div>
      <div style="text-align:center;color:var(--ink-3);font-size:12px;margin-bottom:10px">${i + 1} / ${steps.length}</div>
    `;
  };
  const modalFooter = () => {
    const s = steps[i];
    if (s.next === -1) {
      // 零配置时代（2026-11-26）：主按钮 = 直接关掉开写（免费体验通道已能直接用）；
      // "弄 Key"从必经之路降级成灰色可选项——别把小白的默认路径引去注册页面
      return `<button class="btn" id="wGo">弄一把自己的钥匙（2 分钟）</button>`
           + `<button class="btn btn-primary" id="wWrite">直接开始写</button>`;
    }
    return `<button class="btn btn-primary" id="wNext">${s.btn}</button>`;
  };
  const mount = (mask, close) => {
    const body = mask.querySelector('.modal-body');
    const foot = mask.querySelector('.modal-foot');
    const paint = () => {
      if (body) body.innerHTML = modalBody();
      if (foot) foot.innerHTML = modalFooter();
      const nx = foot && foot.querySelector('#wNext');
      if (nx) nx.addEventListener('click', () => { i = steps[i].next; paint(); });
      const go = foot && foot.querySelector('#wGo');
      if (go) go.addEventListener('click', () => { close(); navigate('settings'); });
      const wr = foot && foot.querySelector('#wWrite');
      if (wr) wr.addEventListener('click', () => close());
    };
    paint();
    // 「先随便看看」等 data-close 按钮由 openModal 的统一点击委托关闭，无需在此重复绑定

    // 议政 A 项（2026-11-22）：向导被随手关掉（X / 先随便看看）时，
    // 顺路弹一次安装提示——前置判断：没装过 + 支持弹 + 没弹过；
    // localStorage 去重防打扰；「去设置」出口不弹（用户有明确目的，别打断）。
    // 弹窗失败静默——设置页的手动入口永远在。
    if (!foot) return;
    foot.addEventListener('click', (e) => {
      if (!e.target.closest('[data-close]')) return;
      setTimeout(() => {
        try {
          if (localStorage.getItem('pwa:auto-prompted')) return;
          if (isStandalone() || !canInstall()) return;
          localStorage.setItem('pwa:auto-prompted', '1');
          promptInstall().catch(() => {});
        } catch { /* 存储不可用就当没这回事 */ }
      }, 600);
    });
  };
  openModal({
    title: '欢迎使用剧作间',
    width: 520,
    body: modalBody(),
    footer: modalFooter(),
    onMount: mount
  });
}

const GUIDE = [
  {
    h: '一分钟上手',
    rows: [
      '<b>创作 → 剧本生成</b>：填一句话故事、人物、冲突 → 生成分场大纲 → 点某一场生成正文 → 保存。上面的「节奏规则」可选三幕 / 场景节奏 / 人味，生成和续写都按它走。',
      '<b>创作 → 续写</b>：接着往下写，每一块都能单独采纳。',
      '<b>创作 → 润色</b>：贴剧本 → 一键拆成逐镜脚本（空间 / 变化 / 光线 / 转场），能直接粘进即梦 / 可灵；同一个页面上还有「文字润色」按场改词句。',
      '<b>创作 → 精读批注</b>：贴一段剧本，逐场告诉你在整部戏里干什么、情绪从哪到哪、视角偏没偏、伏笔收没收。',
      '<b>分镜 → 分镜表</b>：拆成分镜表 → 体检 → 字幕 SRT → 调色卡，一条链路走完。',
      '<b>分镜 → 成片</b>：读懂剧本 → 拆分镜 → 出定帧图 → 自动配音＋配乐＋字幕，合成动态漫（8 种画风 × 2D/3D 双形态，全程免费、不排队，没有任何付费档）。<br>想要真画面：设置页填一个 Pexels 的免费 Key（不绑卡），成片页「画面来源」就能选<b>实拍素材</b>或<b>自动混合</b>——空镜用真人实拍，人物镜 AI 画；也能对任意镜头点「让画面动起来」，用本机显卡让定帧真的动。',
      '<b>评分</b>：剧本、分镜表、成片都能打分——四条赛道（剧情短片 / 竖屏短剧 / 广告 / 实验纪录），七个维度给分，附一条条具体改法和「拿去润色」。',
      '<b>素材</b>：159 条现成素材（人物/场景/道具/金句/桥段/思路/手法/剧作法）。新增生活词库：搜「拖鞋」「分手」这类日常词也有拍法；「手法」类含动作走位卡（进门、对峙逼近、转身决裂等，提示词可直接粘进视频模型）；点「全部词一览」能逛到所有词。也能自己加；「导入」把比赛规则、故事片段、图片、文件夹变成创作的起点。',
      '<b>灵感</b>：从一份材料想出五个方向，选一个展开成完整设定，直接带去生成。',
      '<b>意见反馈</b>：哪里不顺手直接说，作者能看到；不用登录。'
    ]
  },
  {
    h: 'AI 怎么开',
    rows: [
      '去 <a href="https://open.bigmodel.cn" target="_blank" rel="noopener">open.bigmodel.cn</a> 注册 → API Keys → 新建 → 复制。',
      '回到「设置」，粘进 API Key，点「测试连接」，回「正常」就通了。',
      '默认模型 glm-5.3-flash，不用改。写一场戏约两三分钱。',
      '没 Key 或断网时，生成/批注会退到本地版本，界面上会明确标出来。'
    ]
  },
  {
    h: '数据在哪',
    rows: [
      '全部存在你这台设备的浏览器（IndexedDB）里，不经过服务器。',
      '换电脑：旧设备「导出备份」→ 新设备「导入备份」。',
      '别用无痕模式，关掉窗口数据就清了。',
      '超过 7 天没备份，首页会提醒一次。'
    ]
  },
  {
    h: '操作习惯',
    rows: [
      'Ctrl + S：触发当前页的保存按钮。',
      '分镜表格：点格子改，Esc 退出；点整行选中，再点「镜头配方卡」套卡。',
      '正文编辑器停手一秒自动保存，右上角显示保存时间。',
      '同一部剧本在另一个窗口被改过，这边保存时会提示，避免互相覆盖。'
    ]
  },
  {
    h: '装到手机 / 桌面',
    rows: [
      'iPhone：用 Safari 打开 → 分享按钮 → 添加到主屏幕。',
      '安卓：Chrome 菜单 → 安装应用 / 添加到主屏幕。',
      '电脑：Chrome / Edge 地址栏右侧的安装图标。',
      '装好后没有地址栏，断网也能打开；数据还是存在这台设备。'
    ]
  },
  {
    h: '分享给别人',
    rows: [
      '把浏览器地址栏的链接发过去，对方打开就能用，不用注册。',
      '问号后面的访问参数要一起带上（或用设置页的「复制」按钮），漏了会打不开。',
      '每个人的数据各自独立，存在各自浏览器里，互相看不到。',
      '对方要用 AI，得填他自己的 Key——你的 Key 不会跟着链接走。'
    ]
  }
];

export function openGuide() {
  const body = `
    <div class="guide">
      ${GUIDE.map(sec => `
        <section class="guide-sec">
          <h4>${sec.h}</h4>
          <ul>${sec.rows.map(r => `<li>${r}</li>`).join('')}</ul>
        </section>`).join('')}
    </div>
  `;
  openModal({
    title: '使用说明',
    width: 620,
    body,
    footer: `<button class="btn btn-primary" data-close>知道了</button>`
  });
}
