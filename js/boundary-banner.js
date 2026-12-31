/**
 * AI 边界横幅：进入某个创作页时，在页面顶部说明这一环 AI 能帮到什么程度。
 *
 * 为什么放在路由层统一注入：边界是产品的核心规则，不该散落在各页面由作者自己记得写。
 * 新增页面只要在 ROUTE_STAGE 里登记一次，横幅自动出现；没登记的页面不显示，不打扰。
 *
 * 为什么是悬浮不占文档流：2026-12-15 实测——横幅插进文档流会把「生成大纲」「开始润色」
 * 挤出首屏，破坏既有的布局约束（核心按钮首屏可点）。规则要说清楚，但不能挡住干活。
 * 所以改成 fixed 悬浮在右上角，不占高度；详情放 title 悬停，关闭状态记本机。
 *
 * 产品纯净：只讲「这一环 AI 能做什么」，不出现任何赛事、评委、评分字样。
 */
import { AI_BOUNDARY, STAGE_LABEL } from './ai-ledger.js';
import { getMeta, setMeta } from './store.js';

/** 路由 → 环节。创作页一个页面跨两个环节：大纲给建议，正文必须自己写。 */
const ROUTE_STAGE = {
  'write/continue': { stage: 'continue' },
  'write/polish': { stage: 'polish' },
  'write/read': { stage: 'read' },
  'shots/list': { stage: 'shots' },
  'shots/film': { stage: 'film' },
  'assets/imports': { stage: 'imports' },
  'assets/library': { stage: 'library' },
  'write/generate': { stage: 'outline', also: 'body' },
  // 创作工坊：AI 只给润色建议和镜头参考，用不用由学生定
  'create': { stage: 'polish' }
};

/**
 * 环节 → 阶段能力对应（2026-12-16 加）。
 *
 * 为什么要在创作页显示：转型后这是教学平台，学生需要知道「我现在做的这件事
 * 是在练哪一阶段的能力」。否则创作页面看起来还是个人工具，教育属性只停在教学中心。
 * 映射依据 js/edu.js 的四阶段能力清单：
 *   S1 认知与元素：剧本解读、素材研读
 *   S2 单项技能：分镜设计、镜头语言、台词、程式动作
 *   S3 组合技能：场面调度、演员指导
 *   S4 综合创作：剪辑节奏、综合创作
 */
const STAGE_OF = {
  outline: { id: 'S1', ability: '剧本解读' },
  body: { id: 'S2', ability: '台词' },
  continue: { id: 'S2', ability: '台词' },
  polish: { id: 'S2', ability: '台词' },
  read: { id: 'S1', ability: '剧本解读' },
  shots: { id: 'S2', ability: '分镜设计' },
  film: { id: 'S4', ability: '剪辑节奏' },
  imports: { id: 'S1', ability: '素材研读' },
  library: { id: 'S1', ability: '素材研读' },
  docs: { id: 'S3', ability: '综合表达' },
  score: { id: 'S1', ability: '剧本解读' }
};

const LEVEL_STYLE = {
  red: { mark: '●', color: 'var(--color-danger,#b3261e)', bg: 'var(--color-danger-bg,#fdecea)' },
  yellow: { mark: '●', color: 'var(--color-warn,#a15c00)', bg: 'var(--color-warn-bg,#fff4e5)' },
  green: { mark: '●', color: 'var(--color-ok,#1b6e3c)', bg: 'var(--color-ok-bg,#e9f6ee)' }
};

function levelOf(stage) {
  if (AI_BOUNDARY.red.stages.includes(stage)) return 'red';
  if (AI_BOUNDARY.yellow.stages.includes(stage)) return 'yellow';
  return 'green';
}

function chip(stage) {
  const lv = levelOf(stage);
  const b = AI_BOUNDARY[lv];
  const s = LEVEL_STYLE[lv];
  const st = STAGE_OF[stage];
  // 阶段能力：让学生知道这一环在练什么
  const stageTag = st
    ? `<span style="color:var(--color-muted,#888);font-size:12px"> · 练 ${st.id} ${st.ability}</span>`
    : '';
  return `<span title="${b.hint}" style="display:inline-flex;align-items:baseline;gap:5px;white-space:nowrap">
      <span style="color:${s.color};font-size:10px">${s.mark}</span>
      <span><b>${STAGE_LABEL[stage] || stage}</b>：${b.label}${stageTag}</span>
    </span>`;
}

export function boundaryBannerHtml(route) {
  const key = String(route || '').replace(/^#?\/*/, '');
  const hit = ROUTE_STAGE[key];
  if (!hit) return '';
  const lv = levelOf(hit.stage);
  const s = LEVEL_STYLE[lv];
  const chips = hit.also ? `${chip(hit.stage)}<span class="muted">·</span>${chip(hit.also)}` : chip(hit.stage);
  const tip = hit.also
    ? `${AI_BOUNDARY[levelOf(hit.stage)].hint}；${AI_BOUNDARY[levelOf(hit.also)].hint}`
    : AI_BOUNDARY[lv].hint;
  return `
    <div class="ai-boundary-banner" title="${tip}"
         style="position:fixed;bottom:16px;right:18px;z-index:40;max-width:min(92vw,520px);
                display:flex;align-items:center;gap:8px;flex-wrap:wrap;
                border-left:3px solid ${s.color};background:${s.bg};
                box-shadow:0 2px 10px rgba(0,0,0,.10);
                border-radius:6px;padding:5px 8px 5px 10px;font-size:12px;line-height:1.5">
      ${chips}
      <button type="button" data-banner-close aria-label="关闭提示"
              style="border:none;background:transparent;cursor:pointer;font-size:14px;
                     line-height:1;padding:0 2px;color:var(--color-muted,#666)">×</button>
    </div>`;
}

const DISMISS_KEY = 'aiBannerDismissed';

/** 在视口右上角悬浮横幅。不占文档流，不改变任何页面布局。已关闭过则不再显示。 */
export async function injectBoundaryBanner(viewEl) {
  try {
    const old = document.querySelector('.ai-boundary-banner');
    if (old) old.remove();
    const html = boundaryBannerHtml(location.hash);
    if (!html) return;
    const dismissed = await getMeta(DISMISS_KEY);
    if (dismissed && dismissed[location.hash.replace(/^#\/?/, '')]) return;
    const wrap = document.createElement('div');
    wrap.innerHTML = html.trim();
    const banner = wrap.firstElementChild;
    const btn = banner.querySelector('[data-banner-close]');
    if (btn) {
      btn.addEventListener('click', async () => {
        const key = location.hash.replace(/^#\/?/, '');
        const cur = (await getMeta(DISMISS_KEY)) || {};
        cur[key] = true;
        await setMeta(DISMISS_KEY, cur);
        banner.remove();
      });
    }
    document.body.appendChild(banner);
  } catch { /* 横幅失败不影响页面 */ }
}
