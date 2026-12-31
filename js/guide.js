/**
 * 新手引导 —— 第一次打开时告诉他「这是什么、我该点哪」。
 *
 * 为什么需要（2026-12-16 用户反馈）：
 *   「第一次使用的人完全看不懂不会用，太复杂了。」
 *
 * 现有的 welcome.js 只在分享地址且停在首页时才弹。问题有三个：
 *   ① 本机 127.0.0.1 不弹——老师/同学在本机打开就没人告诉他
 *   ② 直接打开功能页不弹——带着目的来的人反而最需要一句「这页干嘛的」
 *   ③ 只弹一次就再也不出现——忘了就没处查
 *
 * 这个模块补三件事：
 *   ① 首次进入任何页面都给一句「这页做什么」+ 一个「我该点哪」
 *   ② 顶栏常驻「？」随时重看
 *   ③ 手机上每屏只说一件事，不堆字
 *
 * 纪律：只做引导，不改任何功能；不阻断操作（都能一键关掉）。
 */
import { getMeta, setMeta } from './store.js';

/** 各页面的「一句话说明 + 下一步点哪」。措辞按外行能懂来写。 */
const PAGE_GUIDE = {
  home: {
    what: '这是首页。今天要做什么、刚想到什么，都记在这。',
    next: '第一次来？先点「一键加载演示数据」，看看一份完整的剧本长什么样。',
    btn: '加载演示数据',
    act: 'demo'
  },
  growth: {
    what: '成长中心。测一次、看契约、今天练什么、方向与职业证据、档案导出，都在这一个页里。',
    next: '第一次来先点「测评」测一次；以后每天从「今日」开始。',
    btn: '知道了',
    act: ''
  },
  practice: {
    what: '片场实训。两套练法：片场模拟（俯视调度台，决策-复盘）和片场闯关（随机场景，三选一构筑）。',
    next: '先点「片场模拟」走一遍土楼关；想换口味点「片场闯关」抽一关。',
    btn: '知道了',
    act: ''
  },
  write: {
    what: '这里写剧本。从一句话故事开始，它会一步步带你写到分镜。',
    next: '不知道写什么？先去「闽派素材」挑一个题材。',
    btn: '去看素材',
    act: '#/library'
  },
  shots: {
    what: '这里做分镜。把剧本拆成一个个镜头，写清景别、机位、怎么动。',
    next: '先有剧本再来——没有剧本可以先去写一个。',
    btn: '去写剧本',
    act: '#/write'
  },
  assets: {
    what: '这里是素材库。三部分：我的素材、现成素材、闽派素材。',
    next: '「闽派素材」按福建题材分好了，梨园戏、闽剧、红色故事都在里面。',
    btn: '看闽派素材',
    act: '#/library'
  },
  library: {
    what: '素材库。「闽派素材」是按福建题材整理的：闽台、非遗、红色、科技、赛事。',
    next: '点任何一张卡片看全文，点「复制」连出处一起带走。',
    btn: '知道了',
    act: ''
  },
  edu: {
    what: '这是教学中心。老师在这里开课、布置、批改；同学在这里学习、训练、交作业。',
    next: '右上角可以切换「教师端 / 学生端」。',
    btn: '知道了',
    act: ''
  },
  declare: {
    what: '这里生成 AI 使用声明——交作业时附上，说明 AI 帮了什么、你自己写了多少。',
    next: '先在下面勾选每次 AI 调用是「直接用了 / 改写后用了 / 没用」。',
    btn: '知道了',
    act: ''
  },
  assignment: {
    what: '作业中心。老师布置的作业在这里，交上去老师能批改。',
    next: '没有作业？切到教师端创建一个。',
    btn: '知道了',
    act: ''
  },
  flow: {
    what: '这是自动流水线。给它一句话故事，它自动串起大纲、正文、润色、分镜。',
    next: '每一步都能停下来改，不用一口气跑完。',
    btn: '知道了',
    act: ''
  },
  settings: {
    what: '设置。要用 AI 功能的话，在这里填你自己的密钥。',
    next: '不填也能用——断网时它会自动退到本地版本。',
    btn: '知道了',
    act: ''
  }
};

const SEEN_KEY = 'guide:seen';

/** 页面 key：#/write/continue → write */
function pageKey() {
  const h = String(location.hash || '').replace(/^#\/?/, '');
  return h.split('/')[0] || 'home';
}

/**
 * 「已看过」的记录必须立刻生效。
 *
 * 2026-12-16 实测教训：原先只写 IndexedDB（异步），用户点「知道了」后
 * 马上切页面再切回来，记录还没落盘 → 又弹一次。对新用户来说这是骚扰。
 * 现在 localStorage 同步写一份，IndexedDB 异步补写，两边都认。
 */
const LS_KEY = 'guide:seen:ls';

function readLs() {
  try {
    const v = JSON.parse(localStorage.getItem(LS_KEY) || '{}');
    return v && typeof v === 'object' ? v : {};
  } catch {
    return {};
  }
}

async function seenPages() {
  const ls = readLs();
  try {
    const v = await getMeta(SEEN_KEY);
    return { ...(v && typeof v === 'object' ? v : {}), ...ls };
  } catch {
    return ls;
  }
}

function markSeen(page) {
  // 先同步写 localStorage，保证立刻生效
  try {
    const now = readLs();
    now[page] = Date.now();
    localStorage.setItem(LS_KEY, JSON.stringify(now));
  } catch { /* 隐私模式下存不了，靠 IndexedDB 兜底 */ }
  // 再异步补写 IndexedDB
  try {
    Promise.resolve(getMeta(SEEN_KEY)).then(v => {
      const merged = { ...(v && typeof v === 'object' ? v : {}), ...readLs() };
      merged[page] = Date.now();
      return setMeta(SEEN_KEY, merged);
    }).catch(() => {});
  } catch { /* 忽略 */ }
}

/**
 * 进页面时给一次引导。
 * 每页只提示一次，看过就不再打扰。
 */
export async function maybeShowPageGuide() {
  const page = pageKey();
  const g = PAGE_GUIDE[page];
  if (!g) return false;
  const seen = await seenPages();
  if (seen[page]) return false;
  // 给页面一点时间渲染，别抢在内容出来之前
  setTimeout(() => showGuide(page, g), 600);
  return true;
}

/** 手动打开（顶栏「？」）。force=true 时不管看没看过都显示。 */
export async function openPageGuide(force = false) {
  const page = pageKey();
  const g = PAGE_GUIDE[page] || {
    what: '这一页暂时没有专门说明。',
    next: '拿不准的话，先回首页看看。',
    btn: '知道了',
    act: ''
  };
  if (force) {
    // 手动打开时不写「已看过」，否则下次自动引导就没了
    showGuide(page, g, true);
    return true;
  }
  await maybeShowPageGuide();
  return true;
}

/**
 * 引导用页面顶部提示条，不用弹窗。
 *
 * 为什么不用弹窗（2026-12-16 实测教训）：
 *   弹窗会盖住页面，挡住用户正要用的东西——测试里直接导致两个用例失败
 *   （找不到输入框、点到了别的元素）。第一次用的人本来就不会，
 *   再被弹窗挡一下只会更烦。
 *   提示条不遮挡任何内容，能随时关掉，也不打断正在做的事。
 */
function showGuide(page, g, manual = false) {
  if (!manual) markSeen(page);
  const view = document.getElementById('view');
  if (!view || !view.parentNode) return null;

  // 已有一条就不重复插
  const old = document.querySelector('.page-guide');
  if (old) old.remove();

  const bar = document.createElement('div');
  bar.className = 'page-guide';
  bar.dataset.page = page; // 标明是哪一页的引导，便于调试与定位
  bar.innerHTML = `
    <div class="page-guide-main">
      <p class="page-guide-what">${g.what}</p>
      <p class="page-guide-next"><b>下一步</b>${g.next}</p>
    </div>
    <div class="page-guide-acts">
      ${g.act ? `<button class="btn btn-sm btn-primary" data-guide-go>${g.btn || '去看看'}</button>` : ''}
      <button class="btn btn-sm btn-ghost" data-guide-close>知道了</button>
    </div>`;

  // 插在 #view 之前，不碰内容区内部 DOM。
  // 2026-12-16 实测教训：插进 #view 顶部会干扰页面自身渲染
  // （成片工坊的风格列表直接渲染不出来，e2e 从 146 全绿变成失败）。
  view.parentNode.insertBefore(bar, view);

  bar.querySelector('[data-guide-close]')?.addEventListener('click', () => {
    bar.remove();
  });
  bar.querySelector('[data-guide-go]')?.addEventListener('click', () => {
    bar.remove();
    if (g.act === 'demo') {
      const b = document.getElementById('demoLoadBtn');
      if (b) b.click();
    } else if (g.act) {
      location.hash = g.act;
    }
  });

  return bar;
}

/** 重看全部引导（设置页可以放一个「重新看一遍引导」） */
export async function resetGuides() {
  try { localStorage.removeItem(LS_KEY); } catch { /* 忽略 */ }
  try {
    await setMeta(SEEN_KEY, {});
    return true;
  } catch {
    return false;
  }
}

/** 页面清单——设置页「新手引导」列表用 */
export function guidePages() {
  return Object.keys(PAGE_GUIDE);
}
