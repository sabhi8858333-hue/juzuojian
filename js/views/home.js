/**
 * 首页总览：今日计划 + 快速备忘 + 各模块摘要
 */
import {
  planTodos, addTodo, toggleTodo, deleteTodo,
  recentMemos, addMemo, deleteMemo,
  summary, unitLabel, getScript,
  state, getMeta, setMeta
} from '../store.js';
import { esc, $, $$, toast, fmtDate, relTime, greeting, copyText } from '../ui.js';
import { navigate } from '../router.js';
import { openAbout } from '../about.js';
import { MINTAI_ITEMS, MINTAI_DOMAINS } from '../mintai-kb.js';
import { listSubs } from '../creation-task.js';
import { hasDemoData, loadDemoCase, clearDemoCase } from '../demo-case.js';

export const TITLE = '首页总览';
export const SUBTITLE = '今天要做什么、刚才想到什么，都在这一页';

function todayLabel() {
  const d = new Date();
  const w = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'][d.getDay()];
  return `${d.getFullYear()} 年 ${d.getMonth() + 1} 月 ${d.getDate()} 日 · ${w}`;
}

export function mount(root) {
  const subs = listSubs();
  const domainCounts = Object.fromEntries(
    MINTAI_DOMAINS.map(d => [d.id, MINTAI_ITEMS.filter(i => i.domain === d.id).length])
  );
  const redCount = MINTAI_ITEMS.filter(i => /古田|长征|红色|革命/.test(i.name + i.one + (i.facts || []).join(''))).length;
  const flow = [
    ['补一课', '课上没听懂的，先补一段', '#/learn'],
    ['挑题材', '福建题材，每条带出处', '#/learn'],
    ['写与改', '写大纲和场次，AI 只给建议', '#/create'],
    ['拆镜头', '镜头表做参考，拍不拍你定', '#/create'],
    ['真去拍', '勾选拍摄清单，带去现场', '#/create'],
    ['交老师', '批注、评语、分数由老师给', '#/teacher']
  ];
  root.innerHTML = `
    <section class="home-hero ft-hero">
      <div class="ft-hero-copy">
        <div class="hero-date">${todayLabel()}</div>
        <h2 class="hero-greet ft-hero-title">挑一个福建题材，<br>写一场能拍的戏。</h2>
        <p class="ft-hero-sub">给影视编导学生的工作台：查福建题材、写大纲和场次、拆镜头、列拍摄清单，再把过程交给老师看。AI 只给建议，写什么由你定。</p>
        <div class="ft-hero-actions">
          <button class="btn btn-primary" data-go="#/create" type="button">进创作工坊</button>
          <button class="btn" data-go="#/learn" type="button">看福建题材</button>
          <button class="btn" id="btnDemoHome" type="button">${hasDemoData() ? '清除示范案例' : '加载教学示范案例'}</button>
          <button class="btn btn-ghost" id="btnAbout" type="button">关于本作品</button>
        </div>
        <div class="ft-hero-meta">
          <span>${greeting()}。本地现有 ${state.scripts.length} 部剧本、${subs.length} 份提交。</span>
          <span>今天可以从找题材开始，也可以接着写上一场。</span>
        </div>
      </div>
      <figure class="ft-hero-art" aria-hidden="true">
        <svg viewBox="0 0 480 300" xmlns="http://www.w3.org/2000/svg">
          <circle cx="388" cy="74" r="46" fill="#c7a35a" opacity=".9"/>
          <circle cx="388" cy="74" r="62" fill="none" stroke="#c7a35a" stroke-opacity=".35"/>
          <path d="M0 238 C 70 206, 130 214, 190 190 C 250 166, 300 180, 360 158 C 404 142, 448 152, 480 140 L480 300 L0 300 Z" fill="#0a2220" opacity=".85"/>
          <g transform="translate(72 205)">
            <ellipse cx="0" cy="0" rx="60" ry="20" fill="#071c1b" opacity=".7"/>
            <circle cx="0" cy="-34" r="48" fill="#123a36" stroke="#c7a35a" stroke-width="1.6"/>
            <circle cx="0" cy="-34" r="26" fill="#0b2624" stroke="#c7a35a" stroke-width="1.2" stroke-opacity=".8"/>
            <path d="M-48 -34 A48 48 0 0 1 48 -34" fill="none" stroke="#b2432d" stroke-width="5" opacity=".85"/>
            <g fill="#c7a35a" opacity=".7">
              <rect x="-34" y="-58" width="6" height="8"/><rect x="-14" y="-66" width="6" height="8"/><rect x="8" y="-66" width="6" height="8"/><rect x="28" y="-58" width="6" height="8"/>
            </g>
          </g>
          <g transform="translate(210 118)">
            <rect x="42" y="98" width="188" height="72" fill="#123a36" stroke="#c7a35a" stroke-opacity=".35"/>
            <g fill="#0d2a28" stroke="#c7a35a" stroke-opacity=".35">
              <rect x="60" y="116" width="26" height="26"/><rect x="104" y="116" width="26" height="26"/><rect x="148" y="116" width="26" height="26"/><rect x="192" y="116" width="26" height="26"/>
            </g>
            <rect x="122" y="128" width="34" height="42" rx="17" fill="#b2432d"/>
            <path d="M10 98 C 58 82, 100 62, 136 28 C 172 62, 214 82, 262 98 L244 112 L28 112 Z" fill="#b2432d" stroke="#8c2f1f" stroke-width="1.4"/>
            <path d="M10 98 C -12 86, -20 66, -12 48" fill="none" stroke="#c7a35a" stroke-width="4" stroke-linecap="round"/>
            <path d="M262 98 C 284 86, 292 66, 284 48" fill="none" stroke="#c7a35a" stroke-width="4" stroke-linecap="round"/>
            <path d="M-12 48 C -4 58, 4 62, 14 62" fill="none" stroke="#c7a35a" stroke-width="2.4" stroke-linecap="round"/>
            <path d="M284 48 C 276 58, 268 62, 258 62" fill="none" stroke="#c7a35a" stroke-width="2.4" stroke-linecap="round"/>
            <g stroke="#e6d3a6" stroke-opacity=".45" stroke-width="1">
              <path d="M44 92 C 82 78, 112 58, 136 38"/><path d="M80 96 C 110 82, 128 68, 140 54"/>
              <path d="M228 92 C 190 78, 160 58, 136 38"/><path d="M192 96 C 162 82, 144 68, 132 54"/>
            </g>
          </g>
          <g fill="none" stroke="#c7a35a" stroke-opacity=".4" stroke-width="1.4">
            <path d="M0 268 C 40 256, 76 256, 112 268 S 184 280, 220 268 S 292 256, 328 268 S 400 280, 436 268 S 472 260, 480 262"/>
            <path d="M0 282 C 40 270, 76 270, 112 282 S 184 294, 220 282 S 292 270, 328 282 S 400 294, 436 282 S 472 274, 480 276" opacity=".6"/>
          </g>
          <g transform="translate(410 190)">
            <rect width="42" height="58" rx="4" fill="#b2432d" stroke="#c7a35a" stroke-opacity=".7"/>
            <text x="21" y="24" text-anchor="middle" font-size="16" font-family="Songti SC, STSong, serif" fill="#fdf6ec">闽</text>
            <text x="21" y="45" text-anchor="middle" font-size="16" font-family="Songti SC, STSong, serif" fill="#fdf6ec">台</text>
          </g>
        </svg>
      </figure>
    </section>

    <div class="card mt-18" id="learnPath">
      <div class="card-h">
        <div class="card-t">从选题到交作业，一共六步</div>
        <div class="card-sub">先补课或找题材，再写大纲、拆镜头、出拍摄清单，最后交给老师。</div>
      </div>
      <div class="card-b">
        <div class="ft-flow">
          ${flow.map(([name, desc, go], i) => `
            <div class="ft-flow-step">
              <span class="ft-flow-k">第 ${i + 1} 步</span>
              <span class="ft-flow-name">${esc(name)}</span>
              <span class="ft-flow-desc">${esc(desc)}</span>
            </div>`).join('')}
        </div>
        <div class="ft-acts">
          <button class="btn btn-sm" data-go="#/learn">学习素材</button>
          <button class="btn btn-sm btn-primary" data-go="#/create">创作工坊</button>
          <button class="btn btn-sm" data-go="#/teacher">教师端</button>
          <button class="btn btn-sm" data-go="#/declare">AI 使用声明</button>
        </div>
        <p class="small muted" style="margin-top:10px;line-height:1.8">老师可以在教师端布置任务并指定福建题材。学生接任务后写大纲和场次，AI 只提供润色建议和镜头参考，是否采纳由学生决定。每次保存都会留下过程记录；教师端能看到原创和 AI 占比、修改记录，并填写批注、评语和分数。</p>
      </div>
    </div>

    <section class="ft-map mt-18" id="ftMap">
      <div class="ft-map-head">
        <div>
          <div class="ft-kicker">闽台文化地图</div>
          <div class="ft-map-title">挑一个能拍的选题</div>
        </div>
        <button class="btn btn-sm" data-topic-go="" type="button">看全部 ${MINTAI_ITEMS.length} 条 →</button>
      </div>
      <div class="ft-map-grid">
        <button class="ft-map-card is-red" data-topic-go="red" type="button">
          <span class="ft-map-name">红色题材</span>
          <span class="ft-map-desc">古田、长征、革命旧址。先查史实，再写人</span>
          <span class="ft-map-count">${redCount} 条</span>
        </button>
        ${MINTAI_DOMAINS.map(d => `
          <button class="ft-map-card" data-topic-go="${esc(d.id)}" type="button">
            <span class="ft-map-name">${esc(d.name)}</span>
            <span class="ft-map-desc">${esc(d.desc || '')}</span>
            <span class="ft-map-count">${domainCounts[d.id] || 0} 条</span>
          </button>`).join('')}
      </div>
    </section>

    <details class="card mt-18" id="homeAiTips">
      <summary style="cursor:pointer;list-style:none;display:flex;align-items:center;gap:8px;padding:13px 20px;flex-wrap:wrap">
        <b>AI 功能：线上直接可用，也可以填自己的 Key</b>
        <span class="small muted">不填也能用，直接点「生成」就行</span>
      </summary>
      <div class="card-b" style="padding-top:4px">
        <div class="small" style="line-height:2.1">
          <b>线上版和手机端</b>不用注册，也不用填 Key，直接点「生成」就能用：每天 20 次免费体验，教室码每天 300 次。<br>
          <b>想不限量，可以填自己的模型 Key</b>：<br>
          1. 点下面任意一家官网，注册账号；<br>
          2. 在官网找到「API Keys」，新建后复制那串码；<br>
          3. 回到本页，打开「设置」，粘贴后点「测试连接」，看到「正常」就可以。
        </div>
        <div class="row" style="gap:8px;flex-wrap:wrap;margin-top:12px">
          <a class="btn btn-sm" href="https://open.bigmodel.cn" target="_blank" rel="noopener">智谱 GLM（推荐 · 有免费额度）</a>
          <a class="btn btn-sm" href="https://platform.deepseek.com" target="_blank" rel="noopener">DeepSeek（便宜）</a>
          <a class="btn btn-sm" href="https://platform.moonshot.cn" target="_blank" rel="noopener">Kimi（长文强）</a>
          <a class="btn btn-sm" href="https://console.volcengine.com/ark" target="_blank" rel="noopener">豆包（短视频腔）</a>
          <button class="btn btn-sm btn-primary" id="tipGoSettings" type="button">去设置粘贴 →</button>
        </div>
        <div class="small muted" style="margin-top:10px">
          素材库、分镜表、备份导出更是全离线可用，不需要 AI。
        </div>
      </div>
    </details>

    <details class="card mt-18" id="homePlanMemo">
      <summary style="cursor:pointer;list-style:none;display:flex;align-items:center;gap:8px;padding:13px 20px;flex-wrap:wrap">
        <b>今日计划 / 备忘</b>
        <span class="badge" id="planCount">0</span>
        <span class="small muted">点开添加待办与随手备忘 · 没做完的会自动顺延</span>
      </summary>
      <div class="grid-2" style="margin:0 0 12px">
        <section class="card">
          <div class="card-h">
            <div class="card-t">学习计划</div>
            <div class="card-sub">没做完的会自动顺延</div>
          </div>
          <div class="card-b">
            <form id="todoForm" class="row" style="margin-bottom:6px">
              <input class="input" id="todoInput" placeholder="加一件事，回车确认（例：写完第 3 集前两场）" autocomplete="off">
              <button class="btn btn-primary" type="submit">添加</button>
            </form>
            <div class="list" id="planList"></div>
          </div>
        </section>

        <section class="card">
          <div class="card-h">
            <div class="card-t">灵感备忘</div>
            <div class="card-sub">随手一句，按下就存</div>
          </div>
          <div class="card-b">
            <form id="memoForm">
              <textarea class="textarea" id="memoInput" rows="2"
                placeholder="一个念头、一句台词、一个要查的东西…（Ctrl + Enter 保存）"></textarea>
              <div class="row" style="margin-top:8px;justify-content:flex-end">
                <button class="btn btn-primary" type="submit">记下来</button>
              </div>
            </form>
            <div id="memoList" style="margin-top:6px"></div>
          </div>
        </section>
      </div>
    </details>

    <div class="grid-4" id="statsRow"></div>
    <details class="card mt-18" id="statsMore">
      <summary style="cursor:pointer;list-style:none;display:flex;align-items:center;gap:8px;padding:12px 20px">
        <b>更多统计</b>
        <span class="small muted">润色稿 / 素材 / 导入材料</span>
      </summary>
      <div class="grid-4" id="statsMoreBody" style="padding:0 20px 14px"></div>
    </details>
    <div id="health"></div>
  `;

  /* ---- 新手三步 ----
     第一次来的人，需要知道先从哪一步开始。
     只在还没有任何剧本、且没关过这张卡的时候显示；关一次就记住。 */
  (async () => {
    if (state.scripts.length) return;
    try { if (await getMeta('guideSeen')) return; } catch { /* 读不到就显示 */ }

    const card = document.createElement('section');
    card.className = 'card mt-18 guide-card';
    card.innerHTML = `
      <div class="card-h">
        <div class="card-t">第一次用？按这个顺序走</div>
        <button class="btn-icon" data-close title="知道了，不再显示">✕</button>
      </div>
      <div class="card-b">
        <div class="guide-step">
          <div class="guide-n">1</div>
          <div>
            <b>先补一课，或者找个福建题材</b>
            <p>去「<b>学习素材</b>」：课上没听懂的补一段；「<b>参考账号</b>」里看别人怎么处理镜头。
            「<b>福建题材</b>」里的红色、戏曲、非遗、民俗等条目都带出处，写之前先查一下，别把文化细节写错。</p>
          </div>
        </div>
        <div class="guide-step">
          <div class="guide-n">2</div>
          <div>
            <b>接任务或自己选题，写大纲和场次</b>
            <p>去「<b>创作工坊 → 接任务 / 选题</b>」：选好的题材会带进剧本。在「<b>写与改</b>」写一句话故事、大纲和每场内容。
            AI 只给润色建议，<b>不代写正文</b>；采纳或拒绝都会记进台账。</p>
          </div>
        </div>
        <div class="guide-step">
          <div class="guide-n">3</div>
          <div>
            <b>拆镜头、列拍摄清单，然后去拍</b>
            <p>去「<b>镜头与提交</b>」：AI 拆的镜头表供参考，拍不拍由你决定。拍摄清单可以勾选、导出 CSV。
            每次保存时写四行「这次改了什么、为什么」，老师能看到。</p>
          </div>
        </div>
        <div class="guide-step">
          <div class="guide-n">4</div>
          <div>
            <b>提交创作包，等老师批注</b>
            <p>提交时会附上 AI 使用声明、台账和版本记录，也能导出说明文档给老师。
            在「<b>教师端</b>」可以看原创/AI 占比和修改痕迹；<b>分数和评语由老师填，系统不打分、不排名</b>。</p>
          </div>
        </div>
        <div class="notice info rich" style="margin-top:4px">
          AI 功能线上版可直接用；本机版在「设置」里填自己的模型 Key，没填时本地规则功能照常可用。
          这个软件没有付费档，也没有充值入口。
        </div>
      </div>
    `;
    $('.home-hero', root).insertAdjacentElement('afterend', card);

    card.querySelector('[data-close]').addEventListener('click', async () => {
      try { await setMeta('guideSeen', true); } catch { /* 存不住也先让用户关掉 */ }
      card.remove();
    });
  })();

  /* ---- 关于本作品 ---- */
  $('#btnAbout', root).addEventListener('click', openAbout);

  /* ---- 教学示范案例一键加载 / 清除 ---- */
  const btnDemoHome = $('#btnDemoHome', root);
  if (btnDemoHome) {
    btnDemoHome.addEventListener('click', async () => {
      if (hasDemoData()) {
        await clearDemoCase();
        toast('已清除演示样本，保留你的真实数据');
      } else {
        await loadDemoCase();
        toast('已载入教学示范案例（演示样本），可进创作工坊或教师端查看完整过程');
      }
      mount(root);
    });
  }

  /* ---- 学习动线入口 ---- */
  $$('[data-go]', root).forEach(b => {
    b.addEventListener('click', () => navigate(b.dataset.go));
  });

  /* ---- 闽台文化地图：带着领域直接去学习素材的题材页 ---- */
  $$('[data-topic-go]', root).forEach(b => {
    b.addEventListener('click', () => {
      try {
        sessionStorage.setItem('studio:learn:tab', 'topic');
        sessionStorage.setItem('studio:learn:domain', b.dataset.topicGo || 'all');
      } catch { /* ignore */ }
      navigate('#/learn');
    });
  });

  // R2 小贴士：一键去设置页粘 Key
  const tipGo = $('#tipGoSettings', root);
  if (tipGo) tipGo.addEventListener('click', () => navigate('#/settings'));

  /* ---- 计划 ---- */
  const planList = $('#planList', root);
  const planCount = $('#planCount', root);
  const todoInput = $('#todoInput', root);

  function renderPlan() {
    const list = planTodos();
    const today = new Date();
    const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;

    if (!list.length) {
      planList.innerHTML = `<div class="empty"><div class="empty-t">今天还没有待办</div>
        <div class="empty-d">可以加一条具体的小事，比如「写第 3 集前两场」。</div></div>`;
    } else {
      planList.innerHTML = list.map(t => {
        const carry = !t.done && t.date !== todayStr;
        return `<div class="list-item ${t.done ? 'done' : ''}" data-id="${t.id}">
          <div class="check ${t.done ? 'on' : ''}" data-act="toggle"></div>
          <div class="todo-text">${esc(t.text)}${carry ? '<span class="carry">顺延</span>' : ''}</div>
          <button class="btn-icon todo-del" data-act="del" title="删除">✕</button>
        </div>`;
      }).join('');
    }
    const undone = list.filter(t => !t.done).length;
    planCount.textContent = undone ? `${undone} 待办` : '全部完成';
    planCount.className = 'badge' + (undone ? ' badge-accent' : '');
  }

  $('#todoForm', root).addEventListener('submit', async e => {
    e.preventDefault();
    const v = todoInput.value.trim();
    if (!v) return;
    todoInput.value = '';
    await addTodo(v);
    renderPlan();
  });

  planList.addEventListener('click', async e => {
    const item = e.target.closest('.list-item');
    if (!item) return;
    const id = item.dataset.id;
    if (e.target.closest('[data-act="toggle"]')) {
      await toggleTodo(id);
      renderPlan();
    } else if (e.target.closest('[data-act="del"]')) {
      await deleteTodo(id);
      renderPlan();
    }
  });

  /* ---- 备忘 ---- */
  const memoList = $('#memoList', root);
  const memoInput = $('#memoInput', root);

  function renderMemos() {
    const list = recentMemos(6);
    if (!list.length) {
      memoList.innerHTML = `<div class="empty" style="padding:18px 0 6px">
        <div class="empty-d">还没有备忘。想到什么随手丢进来，之后搜得到。</div></div>`;
      return;
    }
    memoList.innerHTML = list.map(m => `
      <div class="memo-item" data-id="${m.id}">
        <div class="memo-text" data-act="copy" title="点击复制">${esc(m.text)}</div>
        <div class="row-between">
          <div class="memo-time">${relTime(m.createdAt)}</div>
          <button class="btn-icon todo-del" data-act="del" title="删除" style="width:22px;height:22px;font-size:12px">✕</button>
        </div>
      </div>`).join('');
  }

  async function submitMemo() {
    const v = memoInput.value.trim();
    if (!v) return;
    memoInput.value = '';
    await addMemo(v);
    renderMemos();
    toast('已记下', 'ok');
  }

  $('#memoForm', root).addEventListener('submit', e => { e.preventDefault(); submitMemo(); });
  memoInput.addEventListener('keydown', e => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); submitMemo(); }
  });

  memoList.addEventListener('click', async e => {
    const item = e.target.closest('.memo-item');
    if (!item) return;
    const id = item.dataset.id;
    if (e.target.closest('[data-act="del"]')) {
      await deleteMemo(id);
      renderMemos();
      return;
    }
    if (e.target.closest('[data-act="copy"]')) {
      const text = e.target.closest('.memo-text').textContent;
      copyText(text);
    }
  });

  /* ---- 摘要 ---- */
  const s = summary();
  const counts = s.counts;
  const total = Math.max(1, s.materialCount);
  const bars = ['人物', '场景', '道具', '金句', '桥段', '思路', '手法', '剧作法']
    .map(c => `<i style="width:${Math.max(2, (counts[c] / total) * 100)}%;opacity:${counts[c] ? 1 : .25}"></i>`)
    .join('');

  $('#statsRow', root).innerHTML = `
    <div class="stat" data-go="continue">
      <div class="stat-label">剧本</div>
      <div class="stat-num">${s.scriptCount}<span style="font-size:13px;color:var(--ink-3);font-family:var(--font-ui)"> 部</span></div>
      <div class="stat-hint">${s.lastScript ? '最近：' + esc(s.lastScript.title) : '还没有剧本'}</div>
    </div>
    <div class="stat" data-go="continue">
      <div class="stat-label">本周写作</div>
      <div class="stat-num stat-accent">${s.weeklyWords}<span style="font-size:13px;color:var(--ink-3);font-family:var(--font-ui)"> 字</span></div>
      <div class="stat-hint">近 7 天累计</div>
    </div>
    <div class="stat" data-go="convert">
      <div class="stat-label">分镜表</div>
      <div class="stat-num">${s.storyboardCount}<span style="font-size:13px;color:var(--ink-3);font-family:var(--font-ui)"> 张</span></div>
      <div class="stat-hint">${s.storyboardCount ? '可直接导出拍摄' : '把定稿拆成镜头再拍'}</div>
    </div>
  `;

  // 润色稿 / 素材 / 导入材料收进折叠：想看的人在，首屏不挤
  const statsMore = $('#statsMore', root);
  if (statsMore) {
    $('#statsMoreBody', root).innerHTML = `
      <div class="stat" data-go="polish">
        <div class="stat-label">润色稿</div>
        <div class="stat-num">${s.polishCount}<span style="font-size:13px;color:var(--ink-3);font-family:var(--font-ui)"> 份</span></div>
        <div class="stat-hint">${s.polishCount ? '对照记录都留着' : '还没有润色记录'}</div>
      </div>
      <div class="stat" data-go="library">
        <div class="stat-label">素材</div>
        <div class="stat-num">${s.materialCount}<span style="font-size:13px;color:var(--ink-3);font-family:var(--font-ui)"> 条</span></div>
        <div class="stat-hint">${s.recentMaterials ? '本周新增 ' + s.recentMaterials + ' 条' : '还没有新增'}</div>
        <div class="stat-bars">${bars}</div>
      </div>
      <div class="stat" data-go="imports">
        <div class="stat-label">导入材料</div>
        <div class="stat-num">${s.importCount}<span style="font-size:13px;color:var(--ink-3);font-family:var(--font-ui)"> 条</span></div>
        <div class="stat-hint">${s.unusedImports ? s.unusedImports + ' 条还没用上' : (s.importCount ? '都用过了' : '海报、规则文档、参考图')}</div>
      </div>
    `;
    statsMore.addEventListener('click', e => {
      const card = e.target.closest('[data-go]');
      if (card) navigate(card.dataset.go);
    });
  }

  $('#statsRow', root).addEventListener('click', e => {
    const card = e.target.closest('[data-go]');
    if (card) navigate(card.dataset.go);
  });

  renderPlan();
  renderMemos();

  /* ---- 存储健康与备份提醒 ---- */
  (async () => {
    const box = $('#health', root);
    if (!box) return;
    const parts = [];

    if (!state.storageOk) {
      parts.push(`<div class="notice" style="margin-top:18px;background:var(--err-soft);color:#93302f;border-color:#efd4d2">
        <div><strong>本地存储好像用不了</strong>：现在写的东西可能存不下来。请确认不是无痕模式，并允许这个页面保存数据。</div>
      </div>`);
    }

    const hasData = state.scripts.length + state.materials.length + state.memos.length + state.todos.length > 0;
    if (state.storageOk && hasData) {
      const now = Date.now();
      const last = await getMeta('lastBackupAt');
      const dismissed = await getMeta('backupHintDismissedAt');
      const snoozed = dismissed && now - dismissed < 3 * 86400e3;
      const needTip = !last || now - last > 7 * 86400e3;

      if (needTip && !snoozed) {
        const days = last ? Math.floor((now - last) / 86400e3) : 0;
        const label = last ? `上次导出备份是 ${days} 天前` : '还没有导出过备份';
        parts.push(`<div class="notice" id="backupHint" style="margin-top:18px;align-items:center">
          <span class="grow">${label}。数据只存在这台电脑的浏览器里，清理浏览器数据会一起没掉，建议导一份。</span>
          <button class="btn btn-sm" id="btnGoBackup">去导出</button>
          <button class="btn btn-sm btn-ghost" id="btnSnooze">三天后再说</button>
        </div>`);
      }
    }

    box.innerHTML = parts.join('');
    const go = $('#btnGoBackup', box);
    if (go) go.addEventListener('click', () => navigate('settings'));
    const snooze = $('#btnSnooze', box);
    if (snooze) {
      snooze.addEventListener('click', async () => {
        await setMeta('backupHintDismissedAt', Date.now());
        const el = $('#backupHint', box);
        if (el) el.remove();
      });
    }
  })();

  return {
    unmount() {}
  };
}
