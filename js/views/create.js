/**
 * 创作工坊 —— 编导专业的实践主线。
 *
 * 老师要的闭环：老师从福建题材里挑题布置 → 学生用这个题材写大纲 →
 * AI 只给润色建议（用不用学生自己定）→ 拆镜头 → 出拍摄清单 → 提交 →
 * 教师端看原创占比、AI 占比、修改痕迹，再批改。
 *
 * 不做的事：不刷题、不排名、不自动评分、不把 AI 输出直接当学生作品。
 * 数据只在本机。AI 调用由 ai.js 自动记台账，过程快照由 store.saveScript 自动留。
 */
import {
  state, newScript, saveScript, getScript, sortedScripts, newEpisode, saveStoryboard, getMeta, setMeta
} from '../store.js';
import { MINTAI_ITEMS, MINTAI_DOMAINS, searchMintai } from '../mintai-kb.js';
import { chat, aiConfigured, AIError } from '../ai.js';
import { list as ledgerList, markAdoption, contribution } from '../ai-ledger.js';
import { timeline, evidenceOf, bodyChars } from '../process-trace.js';
import { listTasks, submitWork, listSubs, importReviewPackage } from '../creation-task.js';
import { esc, $, $$, toast, download, openModal, fmtDate, relTime, wordCount } from '../ui.js';
import { buildSubmissionDoc, buildSubmissionPrintable, loadCover, saveCover } from '../submission.js';
import { buildCreationMarkdown, buildShootListCsv, buildPortfolioMarkdown, buildExhibitionHtml, hashWork } from '../export-package.js';
import { analyzeScriptStructure, scanMintaiFacts } from '../script-radar.js';
import { renderDiffHtml } from '../version-diff.js';
import { insertScriptSnippet, formatEpisodeText, moveEpisode, renderStandardScriptPreviewHtml } from '../script-editor.js';
import { offlinePolishAdvice, offlineSplitShots, checkShotsObjective, buildCompliantPolishPrompt, buildCompliantShotsPrompt } from '../ai-offline.js';
import { trackEvent } from '../usage-telemetry.js';

export const TITLE = '创作工坊';
export const SUBTITLE = '选题 → 写大纲 → AI 润色 → 拆镜头 → 拍摄清单 → 提交';

const AUTHOR_KEY = 'studio:creation:author';
const STEP_KEY = 'studio:creation:step';

const TOPIC_FILTERS = [
  { id: 'all', name: '全部题材' },
  { id: 'red', name: '红色题材', match: i => /古田|长征|红色|革命/.test(i.name + i.one + (i.facts || []).join('')) },
  ...MINTAI_DOMAINS.map(d => ({ id: d.id, name: d.name, match: i => i.domain === d.id }))
];

function loadAuthor() {
  try { return JSON.parse(localStorage.getItem(AUTHOR_KEY) || '{}'); } catch { return {}; }
}
function saveAuthor(v) {
  try { localStorage.setItem(AUTHOR_KEY, JSON.stringify(v)); } catch { /* ignore */ }
}
function currentStep() {
  try { return localStorage.getItem(STEP_KEY) || 'task'; } catch { return 'task'; }
}
function setStep(s) {
  try { localStorage.setItem(STEP_KEY, s); } catch { /* ignore */ }
}

function topicNameOf(script) {
  return (script && script.topic && script.topic.name) || '';
}

/* ---------------- 外壳 ---------------- */

export function mount(root) {
  // 从「学习素材 · 福建题材」带过来的题材：接住、建剧本、直接进写作
  let picked = '';
  try {
    picked = sessionStorage.getItem('studio:creation:pickTopic') || '';
    sessionStorage.removeItem('studio:creation:pickTopic');
  } catch { /* ignore */ }
  if (picked) {
    const item = MINTAI_ITEMS.find(x => x.id === picked);
    if (item) { createScriptFrom(item, null, root); return; }
  }
  render(root, currentStep());
}

function render(root, step) {
  setStep(step);
  root.innerHTML = `
    <div class="notice info" style="margin-bottom:14px;line-height:1.8">
      <b>创作流程</b>：老师布置任务，或者自己从福建题材里选一个 → 写大纲和场次 →
      AI 只给润色建议和镜头参考，采纳与否自己决定 → 生成拍摄清单 → 提交给老师看过程。
    </div>
    <div class="seg" id="createTabs" style="margin-bottom:14px">
      <button class="seg-btn ${step === 'task' ? 'on' : ''}" data-s="task">① 接任务 / 选题</button>
      <button class="seg-btn ${step === 'write' ? 'on' : ''}" data-s="write">② 写与改</button>
      <button class="seg-btn ${step === 'shoot' ? 'on' : ''}" data-s="shoot">③ 镜头与提交</button>
      <button class="seg-btn ${step === 'folio' ? 'on' : ''}" data-s="folio">④ 作品集</button>
    </div>
    <div id="createBody"></div>`;
  $$('#createTabs [data-s]', root).forEach(b => {
    b.onclick = () => render(root, b.dataset.s);
  });
  const body = $('#createBody', root);
  if (step === 'write') writeView(root, body);
  else if (step === 'shoot') shootView(root, body);
  else if (step === 'folio') portfolioView(root, body);
  else taskView(root, body);
}

/* ---------------- ① 接任务 / 选题 ---------------- */

function taskView(root, body) {
  const tasks = listTasks();
  const scripts = sortedScripts();
  body.innerHTML = `
    <section class="card">
      <div class="card-h"><div class="card-t">老师布置的创作任务</div><span class="small muted">点「接这个任务」会带着题材进创作</span></div>
      <div class="card-b">
        ${tasks.length ? tasks.map(t => `
          <div class="row-between" style="padding:10px 0;border-bottom:1px solid var(--line,#eee);gap:12px;flex-wrap:wrap">
            <div style="flex:1;min-width:240px">
              <b>${esc(t.title)}</b>
              <div class="small muted" style="margin-top:4px">${esc(t.brief || '（无补充说明）')}</div>
              <div class="small muted" style="margin-top:4px">题材：${esc(t.topicName || '不限')} · 最少 ${t.minChars} 字 ${t.dueAt ? '· 截止 ' + esc(t.dueAt) : ''}</div>
            </div>
            <button class="btn btn-sm btn-primary" data-task="${esc(t.id)}">接这个任务 →</button>
          </div>`).join('') : '<div class="empty"><div class="empty-t">老师还没在这里布置任务</div><div class="small muted">也可以直接从下面的福建题材库自己选题</div></div>'}
      </div>
    </section>

    <section class="card mt-18">
      <div class="card-h"><div class="card-t">福建题材库</div><span class="small muted">每条都带出处。写之前先查一下，别把文化细节写错。</span></div>
      <div class="card-b">
        <div class="row" style="gap:8px;flex-wrap:wrap;margin-bottom:10px">
          ${TOPIC_FILTERS.map(f => `<button class="btn btn-sm ${f.id === 'all' ? 'btn-primary' : ''}" data-filter="${f.id}">${f.name}</button>`).join('')}
          <input class="input" id="topicSearch" placeholder="搜题材，例：南音、歌仔戏、古田" style="flex:1;min-width:180px" />
        </div>
        <div id="topicList"></div>
      </div>
    </section>

    <section class="card mt-18">
      <div class="card-h"><div class="card-t">我的剧本</div><span class="small muted">${scripts.length} 部 · 继续写就点进去</span></div>
      <div class="card-b">
        ${scripts.length ? scripts.map(s => `
          <div class="row-between" style="padding:8px 0;border-bottom:1px solid var(--line,#eee);gap:10px;flex-wrap:wrap">
            <div><b>${esc(s.title)}</b> <span class="small muted">· ${esc(topicNameOf(s) || s.type || '短片')} · ${bodyChars(s)} 字 · ${relTime(s.updatedAt)}</span></div>
            <button class="btn btn-sm" data-open="${esc(s.id)}">继续写 →</button>
          </div>`).join('') : '<div class="small muted">还没有剧本。从上面选一个题材，或者接老师的任务。</div>'}
      </div>
    </section>`;

  let filter = 'all';
  let keyword = '';
  const paintTopics = () => {
    const f = TOPIC_FILTERS.find(x => x.id === filter) || TOPIC_FILTERS[0];
    let rows = keyword ? searchMintai(keyword) : MINTAI_ITEMS.slice();
    if (f.match) rows = rows.filter(f.match);
    rows = rows.slice(0, 12);
    $('#topicList', body).innerHTML = rows.length ? rows.map(it => `
      <div class="ft-topic" data-domain="${esc(it.domain)}">
        <div class="row-between" style="gap:10px;flex-wrap:wrap">
          <div style="flex:1;min-width:220px">
            <span class="ft-domain">${esc((MINTAI_DOMAINS.find(d => d.id === it.domain) || {}).name || it.domain)}</span><b>${esc(it.name)}</b> <span class="small muted">${esc(it.verify || '')}</span>
            <div class="small" style="margin-top:4px;line-height:1.7">${esc(it.one || '')}</div>
            <div class="small muted" style="margin-top:4px">出处：${esc((it.sources || []).map(s => s.t).join('、') || '见条目')}</div>
          </div>
          <button class="btn btn-sm" data-topic="${esc(it.id)}">用这个题材 →</button>
        </div>
      </div>`).join('') : '<div class="small muted">没找到。换个关键词，或者点「全部题材」。</div>';

    $$('#topicList [data-topic]', body).forEach(b => {
      b.onclick = async () => {
        const item = MINTAI_ITEMS.find(x => x.id === b.dataset.topic);
        if (item) await createScriptFrom(item, null, root);
      };
    });
  };
  $$('[data-filter]', body).forEach(b => {
    b.onclick = () => {
      filter = b.dataset.filter;
      $$('[data-filter]', body).forEach(x => x.classList.toggle('btn-primary', x === b));
      paintTopics();
    };
  });
  const input = $('#topicSearch', body);
  input.oninput = () => { keyword = input.value.trim(); paintTopics(); };
  paintTopics();

  $$('[data-task]', body).forEach(b => {
    b.onclick = async () => {
      const t = tasks.find(x => x.id === b.dataset.task);
      if (!t) return;
      const item = t.topicId ? MINTAI_ITEMS.find(x => x.id === t.topicId) : null;
      await createScriptFrom(item, t, root);
    };
  });
  $$('[data-open]', body).forEach(b => {
    b.onclick = () => {
      state.currentScript = getScript(b.dataset.open);
      render(root, 'write');
    };
  });
}

async function createScriptFrom(item, task, root) {
  const script = newScript({
    title: item ? (item.name + '·短片') : (task ? task.title : '未命名剧本'),
    genres: item ? [item.domain] : [],
    logline: item ? (item.one || '') : (task ? task.brief : ''),
    outlineRaw: item && item.creative ? item.creative.map(x => '· ' + x).join('\n') : '',
    // 题材出处随剧本一起走：创作时能看到，提交时创作包里也带得上
    topic: item ? {
      id: item.id, name: item.name, domain: item.domain,
      one: item.one || '',
      facts: (Array.isArray(item.facts) ? item.facts : []).slice(0, 3),
      sources: (Array.isArray(item.sources) ? item.sources : []).map(s => s.t || s).filter(Boolean).slice(0, 5)
    } : null,
    taskId: task ? task.id : '',
    requirement: task ? task.brief : ''
  });
  await saveScript(script);
  trackEvent('topic_pick');
  state.currentScript = script;
  toast('已建好剧本，去「写与改」写大纲');
  render(root, 'write');
}

/* ---------------- ② 写与改 ---------------- */

function writeView(root, body) {
  const scripts = sortedScripts();
  const script = state.currentScript && getScript(state.currentScript.id) ? state.currentScript : scripts[0];
  if (!script) {
    body.innerHTML = '<div class="empty"><div class="empty-t">还没有剧本</div><div class="small muted">先去「接任务 / 选题」建一部。</div></div>';
    return;
  }
  state.currentScript = script;
  const eps = Array.isArray(script.episodes) ? script.episodes : [];

  body.innerHTML = `
    <section class="card">
      <div class="card-h">
        <div class="card-t">写大纲 · 写剧本</div>
        <div class="row" style="gap:8px">
          <select class="input" id="scriptPick" style="width:auto;min-width:180px">
            ${scripts.map(s => `<option value="${esc(s.id)}" ${s.id === script.id ? 'selected' : ''}>${esc(s.title)}</option>`).join('')}
          </select>
          <button class="btn btn-sm" id="toShoot">去镜头与提交 →</button>
        </div>
      </div>
      <div class="card-b">
        ${topicNameOf(script) ? `<div class="small" style="margin-bottom:10px;line-height:1.8">
          题材：<b>${esc(topicNameOf(script))}</b>${script.requirement ? ' · 任务要求：' + esc(script.requirement) : ''}
          ${(script.topic && script.topic.facts || []).length ? `<br><span class="muted">可核验事实：${esc(script.topic.facts.join('；'))}</span>` : ''}
          ${(script.topic && script.topic.sources || []).length ? `<br><span class="muted">出处：${esc(script.topic.sources.join('、'))}（写进正文要能说出来源）</span>` : ''}
        </div>` : ''}
        <div class="field"><label class="field-label">剧名</label><input class="input" id="scTitle" value="${esc(script.title || '')}" /></div>
        <div class="field"><label class="field-label">一句话故事</label><input class="input" id="scLogline" value="${esc(script.logline || '')}" placeholder="谁在什么处境下，做了什么，付出什么代价" /></div>
        <div class="field"><label class="field-label">大纲 <span class="field-hint">先写这个，再写场次</span></label>
          <textarea class="textarea" id="scOutline" rows="5" placeholder="开端 / 转折 / 代价 / 结尾">${esc(script.outlineRaw || '')}</textarea></div>
        <div id="epList"></div>
        <div class="field" style="margin-top:12px">
          <label class="field-label">这次改了什么、为什么 <span class="field-hint">四行就够：意图 / 选择 / 效果 / 下一步 · 随这一版存进过程档案</span></label>
          <textarea class="textarea" id="decisionLog" rows="4" style="min-height:102px" placeholder="意图：想让观众先看到什么&#10;选择：这一版改了哪一句、哪个动作&#10;效果：改完达到了什么&#10;下一步：下一次要试什么">${esc((script.versions || []).slice(-1)[0]?.decision || '')}</textarea>
        </div>
        <div class="row" style="gap:8px;margin-top:10px;flex-wrap:wrap">
          <button class="btn btn-sm" id="addEp">+ 加一场</button>
          <button class="btn btn-sm" id="btnPreviewScript">标准剧本预览</button>
          <button class="btn btn-sm" id="btnRadar">结构与文化事实核查</button>
          ${(script.versions || []).length >= 2 ? '<button class="btn btn-sm" id="btnDiffWrite">对比最近两版改动</button>' : ''}
          <button class="btn btn-sm btn-primary" id="saveScript" data-save>保存（自动留过程证据）</button>
          <span class="small muted" id="writeStat"></span>
        </div>
        <div id="radarBox" class="mt-12"></div>
      </div>
    </section>`;

  let dragFromIdx = -1;
  const paintEps = () => {
    $('#epList', body).innerHTML = eps.map((ep, i) => `
      <div class="card ep-card" data-ep-idx="${i}" draggable="true" style="margin-bottom:10px;box-shadow:none">
        <div class="card-h">
          <div class="row" style="gap:8px;align-items:center">
            <span class="ep-drag-handle" title="拖拽可调整场次顺序">⋮⋮</span>
            <div class="card-t">第 ${i + 1} 场</div>
          </div>
          <div class="row" style="gap:6px;flex-wrap:wrap">
            ${i > 0 ? `<button class="btn btn-sm" data-move-up="${i}" title="上移一场">↑</button>` : ''}
            ${i < eps.length - 1 ? `<button class="btn btn-sm" data-move-down="${i}" title="下移一场">↓</button>` : ''}
            <button class="btn btn-sm" data-polish="${esc(ep.id)}">AI 给润色建议</button>
            <button class="btn btn-sm" data-del="${esc(ep.id)}">删</button>
          </div>
        </div>
        <div class="card-b">
          ${ep.polishNote ? `<details class="notice info" style="margin-bottom:8px"><summary class="small" style="cursor:pointer"><b>润色参考（改写后记得自己删改正文）</b></summary><div class="small" style="white-space:pre-wrap;line-height:1.8;margin-top:6px">${esc(ep.polishNote)}</div></details>` : ''}
          <div class="script-toolbar">
            <span class="small muted">快捷格式：</span>
            <button type="button" class="btn btn-sm" data-ins="scene" data-target="${esc(ep.id)}">+ 场次头</button>
            <button type="button" class="btn btn-sm" data-ins="dialogue" data-target="${esc(ep.id)}">+ 人物对白</button>
            <button type="button" class="btn btn-sm" data-ins="action" data-target="${esc(ep.id)}">+ 动作提示</button>
            <button type="button" class="btn btn-sm" data-ins="transition" data-target="${esc(ep.id)}">+ 转场</button>
            <button type="button" class="btn btn-sm" data-fmt="${esc(ep.id)}">规范格式</button>
          </div>
          <input class="input" data-ep-title="${esc(ep.id)}" value="${esc(ep.title || '')}" placeholder="场次名" style="margin-bottom:8px" />
          <textarea class="textarea" data-ep-body="${esc(ep.id)}" rows="7" placeholder="写这一场：地点、时间、谁进来、谁赢了、观众看到什么">${esc(ep.content || '')}</textarea>
        </div>
      </div>`).join('') || '<div class="small muted">还没有场次。点「加一场」开始写。</div>';

    $$('[data-ep-body]', body).forEach(t => {
      t.oninput = () => { const ep = eps.find(e => e.id === t.dataset.epBody); if (ep) ep.content = t.value; };
    });
    $$('[data-ep-title]', body).forEach(t => {
      t.oninput = () => { const ep = eps.find(e => e.id === t.dataset.epTitle); if (ep) ep.title = t.value; };
    });
    $$('[data-ins]', body).forEach(b => {
      b.onclick = () => {
        const ta = $(`[data-ep-body="${b.dataset.target}"]`, body);
        if (ta) insertScriptSnippet(ta, b.dataset.ins);
      };
    });
    $$('[data-fmt]', body).forEach(b => {
      b.onclick = () => {
        const ep = eps.find(e => e.id === b.dataset.fmt);
        const ta = $(`[data-ep-body="${b.dataset.fmt}"]`, body);
        if (!ep || !ta) return;
        const formatted = formatEpisodeText(ta.value);
        ta.value = formatted;
        ep.content = formatted;
        trackEvent('format_clean');
        toast('已按标准剧本规范标点、冒号与空行');
      };
    });
    const reorder = async (from, to) => {
      const next = moveEpisode(eps, from, to);
      eps.splice(0, eps.length, ...next);
      script.episodes = eps;
      await saveScript(script);
      paintEps();
      toast('场次顺序已调整');
    };
    $$('[data-move-up]', body).forEach(b => {
      b.onclick = () => reorder(Number(b.dataset.moveUp), Number(b.dataset.moveUp) - 1);
    });
    $$('[data-move-down]', body).forEach(b => {
      b.onclick = () => reorder(Number(b.dataset.moveDown), Number(b.dataset.moveDown) + 1);
    });
    $$('.ep-card', body).forEach(card => {
      card.ondragstart = e => {
        // 避免在文本框内选中拖拽文字时触发整卡拖动
        if (e.target && (e.target.tagName === 'TEXTAREA' || e.target.tagName === 'INPUT')) {
          e.preventDefault();
          return;
        }
        dragFromIdx = Number(card.dataset.epIdx);
        card.classList.add('dragging');
      };
      card.ondragend = () => { dragFromIdx = -1; card.classList.remove('dragging'); };
      card.ondragover = e => { e.preventDefault(); };
      card.ondrop = e => {
        e.preventDefault();
        const toIdx = Number(card.dataset.epIdx);
        if (dragFromIdx >= 0 && toIdx >= 0 && dragFromIdx !== toIdx) reorder(dragFromIdx, toIdx);
        dragFromIdx = -1;
      };
    });
    $$('[data-del]', body).forEach(b => {
      b.onclick = () => {
        const i = eps.findIndex(e => e.id === b.dataset.del);
        if (i >= 0 && confirm('删除这一场？')) { eps.splice(i, 1); paintEps(); }
      };
    });
    $$('[data-polish]', body).forEach(b => {
      b.onclick = () => polishEpisode(script, eps.find(e => e.id === b.dataset.polish), root, body);
    });
  };
  paintEps();

  const updateStat = async () => {
    const rows = await ledgerList(script.id);
    const c = contribution(bodyChars(script), rows);
    $('#writeStat', body).textContent = `当前 ${bodyChars(script)} 字 · AI 调用 ${c.calls} 次 · 原创 ${c.humanPct}% / AI 直接采用 ${c.aiPct}%`;
  };
  updateStat();

  const paintRadar = () => {
    const box = $('#radarBox', body);
    if (!box) return;
    const snapScript = {
      ...script,
      title: ($('#scTitle', body)?.value || script.title || '').trim(),
      logline: ($('#scLogline', body)?.value || script.logline || '').trim(),
      outlineRaw: ($('#scOutline', body)?.value ?? script.outlineRaw) || '',
      episodes: eps
    };
    const radar = analyzeScriptStructure(snapScript);
    const hits = scanMintaiFacts(snapScript);
    const cited = new Set((script.topic && Array.isArray(script.topic.citedSources) ? script.topic.citedSources : []));
    box.innerHTML = `
      <div class="radar-grid">
        <div class="radar-card">
          <div class="small"><b>剧作结构自检（客观事实，不打分）</b></div>
          <div class="small muted" style="margin:4px 0 8px">
            ${radar.stats.episodes} 场 · ${radar.stats.chars} 字 · 预计成片约 ${radar.stats.estMinutes} 分钟（按 220 字/分估算）· 动作 ${radar.stats.actionPct}% / 台词 ${radar.stats.dialoguePct}%
          </div>
          ${radar.checks.map(c => `
            <div class="small" style="margin-top:4px;line-height:1.6">
              <span style="color:${c.ok ? '#2f6f5e' : '#b2432d'};font-weight:700">${c.ok ? '✓' : '!'}</span>
              <b>${esc(c.label)}</b>：<span class="muted">${esc(c.tip)}</span>
            </div>`).join('')}
        </div>
        <div class="radar-card">
          <div class="small"><b>闽台文化事实防错雷达</b> <span class="muted">（命中 ${hits.length} 条）</span></div>
          ${hits.length ? hits.map(h => {
            const srcNames = (h.sources || []).map(x => x.t || x).filter(Boolean);
            const isCited = srcNames.some(n => cited.has(n));
            return `<div class="radar-hit">
              <div class="row-between" style="gap:6px">
                <div><b>${esc(h.name)}</b>${h.aka ? ` <span class="small muted">(${esc(h.aka)})</span>` : ''} <span class="small muted">· ${esc(h.verify)}</span></div>
                ${srcNames.length ? `<button class="btn btn-sm" data-cite="${esc(h.id)}">${isCited ? '已记录出处 ✓' : '记录引用出处'}</button>` : ''}
              </div>
              ${h.taboo.length ? `<div class="radar-taboo">别写错：${esc(h.taboo.join('；'))}</div>` : ''}
              <div class="small muted" style="margin-top:3px">出处：${esc(srcNames.join('、') || '见闽台文化库')}</div>
            </div>`;
          }).join('') : '<div class="small muted" style="margin-top:6px">正文或选题中暂未识别到闽台文化条目。提到剧种、非遗或地标时会自动弹出禁忌提示与出处。</div>'}
        </div>
      </div>`;

    $$('[data-cite]', box).forEach(btn => {
      btn.onclick = async () => {
        const hit = hits.find(h => h.id === btn.dataset.cite);
        if (!hit) return;
        const srcList = (hit.sources || []).map(s => s.t || s).filter(Boolean);
        script.topic = script.topic || { id: hit.id, name: hit.name, domain: hit.domain, one: hit.one, facts: hit.facts.slice(0, 3), sources: srcList };
        const prev = Array.isArray(script.topic.citedSources) ? script.topic.citedSources : [];
        script.topic.citedSources = [...new Set([...prev, ...srcList])];
        await saveScript(script);
        toast('已将官方出处记入本剧本引用清单');
        paintRadar();
      };
    });
  };

  $('#btnRadar', body).onclick = () => { trackEvent('radar_check'); paintRadar(); };
  $('#btnPreviewScript', body).onclick = () => {
    trackEvent('script_preview');
    const snap = {
      ...script,
      title: ($('#scTitle', body)?.value || script.title || '').trim(),
      logline: ($('#scLogline', body)?.value || script.logline || '').trim(),
      outlineRaw: ($('#scOutline', body)?.value ?? script.outlineRaw) || '',
      episodes: eps
    };
    const m = openModal({
      title: '标准影视剧本排版预览',
      body: renderStandardScriptPreviewHtml(snap, esc),
      footer: `<button class="btn btn-sm" id="btnPreviewWord">导出标准剧本 Word (.doc)</button>
               <button class="btn btn-sm btn-primary" data-close>关闭</button>`,
      width: 740
    });
    const pw = $('#btnPreviewWord', m.el || document);
    if (pw) {
      pw.onclick = () => {
        m.close?.();
        openWordExportModal(snap);
      };
    }
  };
  const diffBtn = $('#btnDiffWrite', body);
  if (diffBtn) {
    diffBtn.onclick = () => {
      const vers = Array.isArray(script.versions) ? script.versions : [];
      if (vers.length < 2) return;
      const a = vers[vers.length - 2];
      const b = vers[vers.length - 1];
      openModal({
        title: `版本改动对比 · 第 ${vers.length - 1} 版 → 第 ${vers.length} 版`,
        body: renderDiffHtml(a.text || '', b.text || '', esc),
        width: 720
      });
    };
  }

  $('#scriptPick', body).onchange = e => {
    state.currentScript = getScript(e.target.value);
    render(root, 'write');
  };
  $('#toShoot', body).onclick = () => render(root, 'shoot');
  $('#addEp', body).onclick = () => { eps.push(newEpisode('第 ' + (eps.length + 1) + ' 场')); paintEps(); };
  $('#saveScript', body).onclick = async () => {
    script.title = $('#scTitle', body).value.trim() || '未命名剧本';
    script.logline = $('#scLogline', body).value.trim();
    script.outlineRaw = $('#scOutline', body).value;
    script.episodes = eps;
    // 版本正文：每次手动保存留一份，最多 20 版。老师要的「不同版本修改痕迹」靠这个，
    // 过程快照只记字数曲线，看不到正文改了什么。
    const versionText = eps.map(e => `【${e.title || '场'}】\n${e.content || ''}`).join('\n\n');
    const decision = ($('#decisionLog', body)?.value || '').trim();
    script.versions = [...(Array.isArray(script.versions) ? script.versions : []),
      { at: Date.now(), chars: bodyChars(script), text: versionText, decision }].slice(-20);
    await saveScript(script);
    trackEvent('script_save');
    toast('已保存，过程证据自动记下');
    updateStat();
    paintRadar();
  };
}

function openWordExportModal(script) {
  const saved = { ...loadAuthor(), ...loadCover() };
  const m = openModal({
    title: '导出标准影视剧本 Word（含封面 / 题材考据 / 分镜附表）',
    width: 520,
    body: `
      <div class="small muted" style="margin-bottom:10px">填写的信息会自动记在本机，下次导出免重填；留空的项不会出现在封面上。</div>
      <div class="row" style="gap:8px;flex-wrap:wrap;margin-bottom:8px">
        <div class="field" style="flex:1;min-width:160px"><label class="field-label">作者姓名</label><input class="input" id="cvAuthor" value="${esc(saved.author || saved.name || '')}" placeholder="姓名" /></div>
        <div class="field" style="flex:1;min-width:160px"><label class="field-label">学号（选填）</label><input class="input" id="cvSid" value="${esc(saved.studentId || '')}" placeholder="学号" /></div>
      </div>
      <div class="row" style="gap:8px;flex-wrap:wrap">
        <div class="field" style="flex:1;min-width:160px"><label class="field-label">班级</label><input class="input" id="cvClass" value="${esc(saved.className || '')}" placeholder="例：影视编导 2501" /></div>
        <div class="field" style="flex:1;min-width:160px"><label class="field-label">指导教师（选填）</label><input class="input" id="cvAdvisor" value="${esc(saved.advisor || '')}" placeholder="指导教师" /></div>
      </div>`,
    footer: `<button class="btn btn-sm" id="btnPrintHtml">导出打印/PDF版 HTML</button>
             <button class="btn btn-sm btn-primary" id="btnConfirmDoc">下载标准剧本 .doc</button>`
  });
  const box = m.el || document;
  const readCover = () => {
    const c = {
      author: ($('#cvAuthor', box)?.value || '').trim(),
      studentId: ($('#cvSid', box)?.value || '').trim(),
      className: ($('#cvClass', box)?.value || '').trim(),
      advisor: ($('#cvAdvisor', box)?.value || '').trim()
    };
    saveCover(c);
    if (c.author || c.className) saveAuthor({ name: c.author, className: c.className });
    return c;
  };
  $('#btnConfirmDoc', box).onclick = () => {
    const c = readCover();
    trackEvent('export_word');
    download((script.title || '剧本') + '_标准交稿版.doc', buildSubmissionDoc(script, c), 'application/msword');
    m.close?.();
    toast('标准影视剧本 Word 已下载（Word / WPS 可直接打开）');
  };
  $('#btnPrintHtml', box).onclick = () => {
    const c = readCover();
    trackEvent('export_word');
    download((script.title || '剧本') + '_打印版.html', buildSubmissionPrintable(script, c), 'text/html;charset=utf-8');
    m.close?.();
    toast('打印版 HTML 已下载，浏览器打开按 Ctrl+P 可另存为 PDF');
  };
}

function showOfflinePolishModal(script, ep, root, reasonNote = '') {
  const advice = offlinePolishAdvice(script, ep);
  trackEvent('polish_offline');
  const m = openModal({
    title: '离线规则润色建议（未调用大模型）',
    width: 640,
    body: `${reasonNote ? `<div class="notice info small" style="margin-bottom:8px">${esc(reasonNote)}</div>` : ''}
           <div class="small" style="white-space:pre-wrap;line-height:1.85;max-height:50vh;overflow:auto">${esc(advice)}</div>
           <div class="small muted" style="margin-top:10px">本地规则诊断不会计入 AI 生成字数；点「存入本场参考条」可折叠挂在本场上方对照手改。</div>`,
    footer: `<button class="btn btn-sm" data-close>关闭，我自己改</button>
             <button class="btn btn-sm btn-primary" id="btnSaveOfflineNote">存入本场参考条</button>`
  });
  const btn = $('#btnSaveOfflineNote', m.el || document);
  if (btn) {
    btn.onclick = async () => {
      ep.polishNote = advice;
      await saveScript(script);
      m.close?.();
      toast('已存入本场润色参考条（纯本地规则，不计 AI 占比）');
      render(root, 'write');
    };
  }
}

async function polishEpisode(script, ep, root, body) {
  if (!ep) return;
  const text = String(ep.content || '').trim();
  if (!text) { toast('先写一点这一场的内容，再要润色建议', 'warn'); return; }
  if (!aiConfigured()) {
    showOfflinePolishModal(script, ep, root, '当前未配置在线模型或处于纯离线规则模式，已自动使用本地编导规则与闽台文化库生成建议。');
    return;
  }
  const before = await ledgerList(script.id);
  const modal = openModal({
    title: 'AI 正在看这一场……',
    body: '<div style="padding:20px;text-align:center" class="small muted">只给建议，不替你写完整正文</div>',
    width: 460
  });
  try {
    const out = await chat({
      stage: 'polish',
      scriptId: script.id,
      system: buildCompliantPolishPrompt(script),
      user: `剧名：${script.title}\n一句话故事：${script.logline || '（未写）'}\n\n这一场：\n${text.slice(0, 3000)}`,
      maxTokens: 900,
      temperature: 0.6
    });
    trackEvent('polish_ai');
    modal.close?.();
    const after = await ledgerList(script.id);
    const fresh = after.find(r => !before.some(b => b.id === r.id));
    const m2 = openModal({
      title: '润色建议（用不用你定）',
      body: `<div class="small" style="white-space:pre-wrap;line-height:1.9;max-height:50vh;overflow:auto">${esc(out)}</div>
             <div class="small muted" style="margin-top:10px">「按建议自己改写」会把建议放到本场上方作对照参考，不直接覆盖正文，计为改写采纳；「附到场末草稿区」会计入 AI 直接采用。</div>`,
      footer: `<button class="btn btn-sm" id="polishNo">不用，我自己改</button>
               <button class="btn btn-sm" id="polishPartial">按建议自己改写（记为改写采纳）</button>
               <button class="btn btn-sm btn-primary" id="polishYes">附到场末草稿区（记为直接采用）</button>`,
      width: 660
    });
    $('#polishNo', m2.el || document).onclick = async () => {
      if (fresh) await markAdoption(fresh.id, 'rejected');
      m2.close?.();
      toast('已记下：这次建议没用');
    };
    $('#polishPartial', m2.el || document).onclick = async () => {
      if (fresh) await markAdoption(fresh.id, 'partial');
      ep.polishNote = out;
      await saveScript(script);
      m2.close?.();
      toast('已存入本场润色参考条，对照手改不会污染正文');
      render(root, 'write');
    };
    $('#polishYes', m2.el || document).onclick = async () => {
      if (fresh) await markAdoption(fresh.id, 'adopted');
      ep.content = text + '\n\n---【AI 润色参考稿 · 待手动修订】---\n' + out;
      await saveScript(script);
      m2.close?.();
      toast('已附到场末草稿区并保存。记得再自己改一遍，过程会留痕');
      render(root, 'write');
    };
  } catch (e) {
    modal.close?.();
    showOfflinePolishModal(script, ep, root, `在线模型暂时连不上（${(e && e.message) || '网络异常'}），已自动降级为本地离线规则建议。`);
  }
}

/* ---------------- ③ 镜头与提交 ---------------- */

function parseShots(text) {
  const raw = String(text || '');
  const tryParse = s => {
    try {
      const v = JSON.parse(s);
      return Array.isArray(v) ? v : (Array.isArray(v.shots) ? v.shots : null);
    } catch { return null; }
  };
  const fence = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  let arr = fence && tryParse(fence[1]);
  if (!arr) {
    const start = raw.indexOf('[');
    const end = raw.lastIndexOf(']');
    if (start >= 0 && end > start) arr = tryParse(raw.slice(start, end + 1));
  }
  if (!arr) return [];
  return arr.slice(0, 40).map((r, i) => ({
    no: Number(r.no || r.shot || i + 1),
    size: String(r.size || r.shotSize || '中景'),
    camera: String(r.camera || '固定'),
    picture: String(r.picture || r.image || r.desc || ''),
    seconds: Number(r.seconds || r.duration || 3),
    sound: String(r.sound || ''),
    place: String(r.place || r.location || ''),
    role: String(r.role || r.character || ''),
    prop: String(r.prop || r.props || '')
  })).filter(x => x.picture);
}

function shootListOf(shots, script) {
  const pick = key => [...new Set(shots.map(s => String(s[key] || '').split(/[，,、]/).map(x => x.trim()).filter(Boolean)).flat())].slice(0, 20);
  const places = shots.length ? pick('place') : ['（从剧本场次里自己填）'];
  const roles = shots.length ? pick('role') : ['（从剧本人物里自己填）'];
  const props = shots.length ? pick('prop') : ['（从剧本道具里自己填）'];
  return {
    places: places.length ? places : ['（待填）'],
    roles: roles.length ? roles : ['（待填）'],
    props: props.length ? props : ['（待填）'],
    gears: ['相机', '三脚架/稳定器', '收音设备', '补光设备', '场记板'],
    note: '拍摄前按这张表核对。设备清单是通用项，按你的实际器材改。'
  };
}

function shootListHtml(list) {
  const done = list.done && typeof list.done === 'object' ? list.done : {};
  const groups = [['场地', 'places'], ['人物', 'roles'], ['道具', 'props'], ['器材', 'gears']];
  const body = groups.map(([label, key]) => {
    const items = (Array.isArray(list[key]) ? list[key] : []).filter(Boolean);
    if (!items.length) return '';
    return `<div style="margin-bottom:8px"><b>${label}</b><br>` + items.map((it, i) => {
      const k = key + ':' + i;
      return `<label class="small" style="display:block;margin-top:3px;cursor:pointer"><input type="checkbox" data-sh="${esc(k)}" ${done[k] ? 'checked' : ''}> ${esc(it)}</label>`;
    }).join('') + '</div>';
  }).join('');
  return body + (list.note ? `<div class="small muted" style="margin-top:8px">${esc(list.note)}</div>` : '');
}

async function buildWorkPayload(script, author, className) {
  const traceRows = await timeline(script.id);
  const ledgerRows = await ledgerList(script.id);
  const chars = bodyChars(script);
  const evidence = evidenceOf(traceRows, chars);
  const led = contribution(chars, ledgerRows);
  const declaration = `人工智能使用声明\n作品：${script.title}\n学生：${author}\n\n` +
    `正文 ${chars} 字；AI 调用 ${led.calls} 次；直接采用 ${led.aiDirectChars} 字（约占 ${led.aiPct}%）；` +
    `改写后采用 ${led.aiPartialChars} 字；未采纳 ${led.aiRejectedChars} 字。\n` +
    `环节：${ledgerRows.map(r => r.stageLabel).filter((v, i, a) => a.indexOf(v) === i).join('、') || '未调用 AI'}。\n` +
    `过程快照 ${evidence.stats.snapshots} 次，写作轮次 ${evidence.stats.sessions}。\n` +
    `工具：剧作间（本机浏览器），AI 调用经本机代理转发，未上传完整剧本。`;
  const task = listTasks().find(t => t.id === script.taskId);
  const work = {
    taskId: script.taskId || '',
    scriptId: script.id,
    title: script.title,
    author,
    className,
    topicName: topicNameOf(script),
    topic: script.topic || null,
    logline: script.logline || '',
    outlineRaw: script.outlineRaw || '',
    taskTitle: task ? task.title : '',
    chars,
    text: script.episodes.map(e => `【${e.title || '场'}】\n${e.content || ''}`).join('\n\n'),
    versions: script.versions || [],
    shots: script.shots || [],
    shootList: script.shootList || shootListOf([], script),
    evidence,
    ledger: led,
    declaration,
    taskBrief: task ? task.brief : ''
  };
  return { work, declaration, evidence, led, chars };
}

function shootView(root, body) {
  const scripts = sortedScripts();
  const script = state.currentScript && getScript(state.currentScript.id) ? state.currentScript : scripts[0];
  if (!script) {
    body.innerHTML = '<div class="empty"><div class="empty-t">还没有剧本</div><div class="small muted">先去「接任务 / 选题」建一部。</div></div>';
    return;
  }
  state.currentScript = script;
  const shots = Array.isArray(script.shots) ? script.shots : [];
  if (!script.shootList) script.shootList = shootListOf(shots, script);
  const list = script.shootList;

  const totalSec = shots.reduce((n, s) => n + (Number(s.seconds) || 0), 0);
  const sizeCounts = {};
  shots.forEach(s => { const k = s.size || '中景'; sizeCounts[k] = (sizeCounts[k] || 0) + 1; });
  const sizeSummary = Object.entries(sizeCounts).map(([k, v]) => `${k}${v}`).join(' · ');

  body.innerHTML = `
    <section class="card">
      <div class="card-h"><div class="card-t">镜头表 · ${esc(script.title)}</div><span class="small muted">${bodyChars(script)} 字正文</span></div>
      <div class="card-b">
        ${(script.topic && script.topic.sources || []).length ? `<div class="small muted" style="margin-bottom:8px;line-height:1.8">题材出处：${esc(script.topic.sources.join('、'))}${(script.topic.citedSources || []).length ? '（已核对引用：' + esc(script.topic.citedSources.join('、')) + '）' : ''}</div>` : ''}
        <div class="row" style="gap:8px;flex-wrap:wrap;margin-bottom:10px">
          <button class="btn btn-sm" id="backWrite">← 回去改剧本</button>
          <button class="btn btn-sm btn-primary" id="genShots">让 AI 拆镜头</button>
          <button class="btn btn-sm" id="addShotBtn">+ 新增镜头</button>
          ${shots.length ? '<button class="btn btn-sm" id="btnLintShots">分镜体检</button>' : ''}
          <button class="btn btn-sm" id="makeList">生成拍摄清单</button>
          <button class="btn btn-sm" id="exportListCsv">导出清单 CSV</button>
        </div>
        <div id="shotLintBox"></div>
        ${shots.length ? `<div class="small muted" id="shotSummary" style="margin-bottom:8px">共 ${shots.length} 镜 · 预计总时长 ${totalSec} 秒（约 ${Math.round(totalSec / 6) / 10} 分钟）${sizeSummary ? ' · 景别：' + esc(sizeSummary) : ''}</div>` : ''}
        <div id="shotTable">${shots.length ? shots.map((s, idx) => `
          <div class="shot-row small">
            <div class="row-between" style="gap:8px;flex-wrap:wrap">
              <div class="shot-meta-tags">
                <span class="shot-no-badge">镜 ${esc(s.no)}</span>
                <span class="shot-pill">${esc(s.size)}</span>
                <span class="shot-pill">${esc(s.camera)}</span>
                <span class="shot-pill">${esc(s.seconds)}s</span>
                ${s.place ? `<span class="shot-pill">场地：${esc(s.place)}</span>` : ''}
                ${s.role ? `<span class="shot-pill">人物：${esc(s.role)}</span>` : ''}
                ${s.prop ? `<span class="shot-pill">道具：${esc(s.prop)}</span>` : ''}
              </div>
              <button class="btn btn-sm" data-del-shot="${idx}">删</button>
            </div>
            <div style="margin-top:6px;line-height:1.7">${esc(s.picture)}${s.sound ? '<br><span class="muted">声音：' + esc(s.sound) + '</span>' : ''}</div>
          </div>`).join('') : '<div class="small muted">还没有镜头表。写完剧本后点「让 AI 拆镜头」或「+ 新增镜头」。</div>'}</div>
      </div>
    </section>

    <section class="card mt-18">
      <div class="card-h"><div class="card-t">拍摄清单</div><span class="small muted">拿着这张表去拍，不是另一种做题</span></div>
      <div class="card-b">
        <div id="shootList">${shootListHtml(list)}</div>
        <div class="row" style="gap:8px;flex-wrap:wrap;margin-top:10px">
          <select class="input" id="customShootCat" style="width:auto">
            <option value="places">场地</option>
            <option value="roles">人物</option>
            <option value="props">道具</option>
            <option value="gears">器材</option>
          </select>
          <input class="input" id="customShootName" placeholder="手动补充一项（如：油纸伞、收音麦克风）" style="flex:1;min-width:180px" />
          <button class="btn btn-sm" id="addShootItemBtn">+ 添加</button>
        </div>
      </div>
    </section>

    <section class="card mt-18">
      <div class="card-h"><div class="card-t">提交给老师</div><span class="small muted">连同过程证据、AI 使用台账一起交</span></div>
      <div class="card-b">
        <div class="row" style="gap:10px;flex-wrap:wrap">
          <input class="input" id="authorName" placeholder="姓名" value="${esc(loadAuthor().name || '')}" style="width:130px" />
          <input class="input" id="authorClass" placeholder="班级" value="${esc(loadAuthor().className || '')}" style="width:160px" />
          <button class="btn btn-sm btn-primary" id="submitWork">提交创作包</button>
          <button class="btn btn-sm" id="exportSubmit">导出提交包（给老师）</button>
          <button class="btn btn-sm" id="exportMd">导出创作包说明（MD）</button>
          <button class="btn btn-sm" id="exportDoc">导出剧本文档</button>
        </div>
        <div class="small muted" style="margin-top:10px;line-height:1.8" id="submitHint"></div>
      </div>
    </section>`;

  $('#backWrite', body).onclick = () => render(root, 'write');

  const runOfflineShotsFallback = async (reason = '') => {
    const { shots: localShots } = offlineSplitShots(script);
    if (!localShots.length) { toast('正文内容太短，暂时拆不出镜头', 'warn'); return; }
    script.shots = localShots;
    script.shootList = { ...shootListOf(localShots, script), done: (script.shootList && script.shootList.done) || {} };
    await saveStoryboard({ id: 'sb:' + script.id, scriptId: script.id, title: script.title, rows: localShots, createdAt: Date.now() });
    await saveScript(script);
    trackEvent('shots_offline');
    toast(reason || `已按本地离线视听规则拆出 ${localShots.length} 个镜头（含场地与道具提取）`);
    render(root, 'shoot');
  };

  $('#genShots', body).onclick = async () => {
    const text = script.episodes.map(e => e.content || '').join('\n\n').slice(0, 5000);
    if (!text.trim()) { toast('先写正文，再拆镜头', 'warn'); return; }
    if (!aiConfigured()) {
      await runOfflineShotsFallback();
      return;
    }
    const modal = openModal({ title: 'AI 正在拆镜头……', body: '<div style="padding:20px;text-align:center" class="small muted">镜头表只是参考，拍摄由你决定</div>', width: 420 });
    try {
      const out = await chat({
        stage: 'shots',
        scriptId: script.id,
        system: buildCompliantShotsPrompt(script),
        user: `剧名：${script.title}\n${script.logline || ''}\n\n剧本：\n${text}`,
        maxTokens: 2400,
        temperature: 0.5
      });
      modal.close?.();
      const parsed = parseShots(out);
      if (!parsed.length) {
        await runOfflineShotsFallback('在线模型返回格式不完整，已自动切换为本地规则拆镜');
        return;
      }
      script.shots = parsed;
      await saveStoryboard({ id: 'sb:' + script.id, scriptId: script.id, title: script.title, rows: parsed, createdAt: Date.now() });
      await saveScript(script);
      trackEvent('shots_ai');
      toast('镜头表已生成，保存好了');
      render(root, 'shoot');
    } catch (e) {
      modal.close?.();
      await runOfflineShotsFallback(`在线模型未连通，已自动降级为本地规则拆出镜头表`);
    }
  };

  const lintBtn = $('#btnLintShots', body);
  if (lintBtn) {
    lintBtn.onclick = () => {
      trackEvent('shots_lint');
      const issues = checkShotsObjective(shots);
      const box = $('#shotLintBox', body);
      if (!box) return;
      box.innerHTML = issues.length
        ? `<div class="notice info small" style="margin-bottom:10px;line-height:1.75">
            <b>分镜客观体检（共 ${issues.length} 条可执行提醒，不打分）：</b><br>
            ${issues.map(it => `· <b>${esc(it.msg)}</b> —— <span class="muted">${esc(it.fix)}</span>`).join('<br>')}
           </div>`
        : `<div class="notice info small" style="margin-bottom:10px">✓ 分镜客观体检：景别衔接、单镜时长与全景/特写覆盖未见明显硬伤。</div>`;
    };
  }

  $('#addShotBtn', body).onclick = () => {
    const m = openModal({
      title: '手动新增镜头',
      body: `<div class="row" style="gap:8px;flex-wrap:wrap;margin-bottom:8px">
          <input class="input" id="msSize" value="中景" placeholder="景别" style="width:100px" />
          <input class="input" id="msCam" value="固定" placeholder="运镜" style="width:100px" />
          <input class="input" id="msSec" type="number" min="1" value="4" placeholder="秒数" style="width:80px" />
        </div>
        <div class="field"><label class="field-label">画面变化</label><textarea class="textarea" id="msPic" rows="2" placeholder="人物做什么动作，画面里发生什么变化"></textarea></div>
        <div class="row" style="gap:8px;flex-wrap:wrap">
          <input class="input" id="msPlace" placeholder="场地" style="flex:1;min-width:110px" />
          <input class="input" id="msRole" placeholder="人物" style="flex:1;min-width:110px" />
          <input class="input" id="msProp" placeholder="道具" style="flex:1;min-width:110px" />
        </div>`,
      footer: `<button class="btn btn-sm" id="msCancel">取消</button><button class="btn btn-sm btn-primary" id="msOk">加入镜头表</button>`,
      width: 520
    });
    $('#msCancel', m.el || document).onclick = () => m.close?.();
    $('#msOk', m.el || document).onclick = async () => {
      const pic = ($('#msPic', m.el || document)?.value || '').trim();
      if (!pic) { toast('写一下画面内容', 'warn'); return; }
      script.shots = [...shots, {
        no: shots.length + 1,
        size: ($('#msSize', m.el || document)?.value || '中景').trim(),
        camera: ($('#msCam', m.el || document)?.value || '固定').trim(),
        seconds: Math.max(1, Number($('#msSec', m.el || document)?.value) || 4),
        picture: pic,
        sound: '',
        place: ($('#msPlace', m.el || document)?.value || '').trim(),
        role: ($('#msRole', m.el || document)?.value || '').trim(),
        prop: ($('#msProp', m.el || document)?.value || '').trim()
      }];
      await saveScript(script);
      m.close?.();
      toast('已加入镜头表');
      render(root, 'shoot');
    };
  };

  $$('[data-del-shot]', body).forEach(b => {
    b.onclick = async () => {
      const idx = Number(b.dataset.delShot);
      script.shots = shots.filter((_, i) => i !== idx).map((s, i) => ({ ...s, no: i + 1 }));
      await saveScript(script);
      toast('已删除该镜头');
      render(root, 'shoot');
    };
  });

  $('#makeList', body).onclick = async () => {
    const oldDone = (script.shootList && script.shootList.done) || {};
    script.shootList = { ...shootListOf(shots, script), done: oldDone };
    await saveScript(script);
    toast('拍摄清单已生成');
    render(root, 'shoot');
  };

  $('#addShootItemBtn', body).onclick = async () => {
    const cat = $('#customShootCat', body).value;
    const name = $('#customShootName', body).value.trim();
    if (!name) { toast('输入要补充的条目名称', 'warn'); return; }
    const arr = Array.isArray(script.shootList[cat]) ? script.shootList[cat].filter(x => !String(x).startsWith('（从剧本')) : [];
    if (!arr.includes(name)) arr.push(name);
    script.shootList[cat] = arr;
    await saveScript(script);
    toast('已加入拍摄清单');
    render(root, 'shoot');
  };

  $$('#shootList [data-sh]', body).forEach(cb => {
    cb.onchange = async () => {
      script.shootList.done = script.shootList.done || {};
      script.shootList.done[cb.dataset.sh] = cb.checked;
      await saveScript(script);
      toast(cb.checked ? '已标记带齐' : '已改回待办');
    };
  });

  $('#exportListCsv', body).onclick = () => {
    download((script.title || '剧本') + '_拍摄清单.csv', buildShootListCsv(script.shootList), 'text/csv;charset=utf-8');
  };

  $('#exportSubmit', body).onclick = async () => {
    const author = $('#authorName', body).value.trim() || '未署名';
    const className = $('#authorClass', body).value.trim();
    const { work, declaration } = await buildWorkPayload(script, author, className);
    download((script.title || '作品') + '_提交包.json', JSON.stringify({
      kind: 'juzuo-submission',
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      work,
      integrity: hashWork(work),
      script: { title: script.title, logline: script.logline || '', outlineRaw: script.outlineRaw || '', topic: script.topic || null },
      declaration,
      note: '把这个文件发给老师，老师在「教师端 → 导入学生提交包」导入。'
    }, null, 2), 'application/json');
    toast('提交包已导出，发给老师导入');
  };

  $('#exportMd', body).onclick = async () => {
    const author = $('#authorName', body).value.trim() || '未署名';
    const className = $('#authorClass', body).value.trim();
    const { work, declaration } = await buildWorkPayload(script, author, className);
    download((script.title || '作品') + '_创作包说明.md',
      buildCreationMarkdown({ work, script, declaration }), 'text/markdown;charset=utf-8');
    toast('创作包说明已导出，可直接给老师');
  };

  $('#exportDoc', body).onclick = () => {
    openWordExportModal(script);
  };

  $('#submitWork', body).onclick = async () => {
    const author = $('#authorName', body).value.trim();
    const className = $('#authorClass', body).value.trim();
    if (!author) { toast('填一下姓名再提交', 'warn'); return; }
    saveAuthor({ name: author, className });
    const { work, declaration, evidence, led, chars } = await buildWorkPayload(script, author, className);
    const sub = submitWork(work);
    download((script.title || '作品') + '_创作包.json', JSON.stringify({
      kind: 'juzuo-submission',
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      work: sub,
      integrity: hashWork(sub),
      script,
      declaration,
      note: '把这个文件发给老师导入；过程证据由工具自动记录，学生不可编辑；原创占比是事实统计，不作原创性判定。'
    }, null, 2), 'application/json');
    $('#submitHint', body).innerHTML = `<b style="color:#1b6e3c">已提交</b> · ${fmtDate(sub.at, true)}<br>
      正文 ${chars} 字 · 过程快照 ${evidence.stats.snapshots} 次 · AI 直接采用 ${led.aiPct}% · 原创 ${led.humanPct}%<br>
      同时下载了一份提交包 JSON：发给老师，在教师端「导入学生提交包」导入。<br>`;
    toast('已提交，教师端可看过程');
  };

  const hints = $('#submitHint', body);
  if (hints) {
    (async () => {
      const rows = await ledgerList(script.id);
      const led = contribution(charsOf(script), rows);
      hints.textContent = `提交前自查：${bodyChars(script)} 字 · AI 直接采用 ${led.aiPct}% · 过程会自动附上。`;
    })();
  }
}

/* ---------------- ④ 作品集 ---------------- */

function openFolioCard(id) {
  const s = listSubs().find(x => x.id === id);
  if (!s) return;
  const led = s.ledger || {};
  const anns = s.annotations && typeof s.annotations === 'object' ? Object.entries(s.annotations) : [];
  const m = openModal({
    title: '展映卡 · ' + (s.title || '未命名作品'),
    width: 640,
    body: `<div style="border-radius:14px;padding:20px;background:linear-gradient(150deg,#0d2a28,#1b4742);border:1px solid rgba(199,163,90,.45);color:#fff">
        <div class="small" style="opacity:.75">创作作品集 · 展映卡</div>
        <div style="font-size:26px;font-weight:700;margin:6px 0">${esc(s.title || '未命名作品')}</div>
        <div class="small" style="opacity:.9">${esc(s.author || '未署名')} · ${esc(s.className || '未填班级')} · ${esc(s.topicName || '自选题材')}</div>
        <div style="margin-top:12px;font-size:14px;line-height:1.8">${esc(s.logline || '（未写一句话故事）')}</div>
      </div>
      <div class="small" style="line-height:2;margin-top:12px">
        <b>字数</b>：${s.chars || 0} 字　<b>版本</b>：${(s.versions || []).length} 版　<b>镜头</b>：${(s.shots || []).length} 个<br>
        <b>原创 / AI 直接采用</b>：${led.humanPct == null ? '—' : led.humanPct + '%'} / ${led.aiPct == null ? '—' : led.aiPct + '%'}（事实统计）<br>
        <b>教师评价</b>：${s.score == null ? '待批改' : s.score + ' 分'}${s.comment ? ' · ' + esc(s.comment) : ''}
        ${anns.length ? '<br><b>教师批注</b><br>' + anns.map(([i, t]) => '· 第 ' + (Number(i) + 1) + ' 版：' + esc(t)).join('<br>') : ''}
      </div>
      <div class="aigc-badge" style="margin-top:8px">AIGC 参与标识：${led.aiPct > 0 ? `含 AI 辅助参考（直接采用约 ${led.aiPct}%）` : '纯手工创作（未直接采用 AI 正文）'} · 指纹 ${esc(hashWork(s))}</div>
      <details style="margin-top:10px"><summary class="small" style="cursor:pointer"><b>大纲与正文</b></summary>
        <div class="small" style="white-space:pre-wrap;line-height:1.9;max-height:40vh;overflow:auto;margin-top:8px">${esc((s.outlineRaw ? '【大纲】\n' + s.outlineRaw + '\n\n' : '') + (s.text || ''))}</div>
      </details>`,
    footer: `<button class="btn btn-sm" id="folioPoster">导出展映海报（HTML）</button><button class="btn btn-sm btn-primary" data-close>关闭</button>`
  });
  const posterBtn = $('#folioPoster', m.el || document);
  if (posterBtn) {
    posterBtn.onclick = () => {
      download((s.title || '作品') + '_展映海报.html', buildExhibitionHtml(s), 'text/html;charset=utf-8');
      toast('展映海报 HTML 已导出，浏览器打开可直接打印存图');
    };
  }
}

function portfolioView(root, body) {
  const all = listSubs();
  const graded = all.filter(s => s.score != null).length;
  let pf = 'all';
  let current = all.slice();
  body.innerHTML = `
    <section class="card">
      <div class="card-h">
        <div class="card-t">我的作品集</div>
        <span class="small muted">${all.length} 部 · 已批改 ${graded} 部 · 可展示、可导出</span>
      </div>
      <div class="card-b">
        <div class="notice info" style="margin-bottom:12px;line-height:1.8">
          这里列出你提交过的作品：题材出处、字数、版本、原创和 AI 占比、教师评语。分数和评语由老师填写，系统不排名。<br>
          如果老师和学生不在同一台电脑：在「镜头与提交」导出<b>提交包 JSON</b> 发给老师；老师批改后发回<b>审阅包 JSON</b>，点下面「导入老师审阅包」就能看到批注和分数。
        </div>
        <div class="row" style="gap:8px;flex-wrap:wrap;margin-bottom:12px">
          <button class="btn btn-sm btn-primary" data-pf="all">全部</button>
          <button class="btn btn-sm" data-pf="graded">已批改</button>
          <button class="btn btn-sm" data-pf="pending">待批改</button>
          <button class="btn btn-sm" id="folioExport">导出作品集（MD）</button>
          <label class="btn btn-sm" style="margin:0">导入老师审阅包
            <input type="file" id="importReview" accept=".json,application/json" multiple style="display:none" />
          </label>
        </div>
        <div id="folioList"></div>
      </div>
    </section>`;

  const paint = () => {
    current = all.slice();
    if (pf === 'graded') current = current.filter(s => s.score != null);
    if (pf === 'pending') current = current.filter(s => s.score == null);
    const el = $('#folioList', body);
    if (!current.length) {
      el.innerHTML = '<div class="empty"><div class="empty-t">还没有作品</div><div class="small muted">去「镜头与提交」交第一份创作包。</div></div>';
      return;
    }
    el.innerHTML = current.map(s => {
      const led = s.ledger || {};
      const annN = s.annotations && typeof s.annotations === 'object' ? Object.keys(s.annotations).length : 0;
      return `<div class="ft-folio" style="border:1px solid var(--line,#eee);border-radius:14px;padding:14px;margin-bottom:12px;background:var(--bg-soft,#f8f8f6)">
        <div class="row-between" style="gap:10px;flex-wrap:wrap">
          <div style="flex:1;min-width:240px">
            <div class="small muted">${fmtDate(s.at, true)} · ${esc(s.author || '未署名')} · ${esc(s.className || '未填班级')}</div>
            <div style="font-size:18px;font-weight:700;margin:4px 0">${esc(s.title || '未命名作品')}</div>
            <div class="small muted">题材：${esc(s.topicName || '自选')} · ${s.chars || 0} 字 · ${(s.versions || []).length} 版 · 镜头 ${(s.shots || []).length} 个${annN ? ' · 批注 ' + annN + ' 条' : ''}</div>
            <div class="small" style="margin-top:4px">原创 ${led.humanPct == null ? '—' : led.humanPct + '%'} / AI 直接采用 ${led.aiPct == null ? '—' : led.aiPct + '%'} · 教师 ${s.score == null ? '待批改' : s.score + ' 分'}</div>
            ${s.comment ? `<div class="small" style="margin-top:4px">教师评语：${esc(s.comment)}</div>` : ''}
          </div>
          <div class="row" style="gap:6px;flex-wrap:wrap">
            <button class="btn btn-sm" data-pf-view="${esc(s.id)}">看展映卡</button>
            <button class="btn btn-sm" data-pf-md="${esc(s.id)}">导出这部</button>
          </div>
        </div>
      </div>`;
    }).join('');

    $$('[data-pf-view]', el).forEach(b => { b.onclick = () => openFolioCard(b.dataset.pfView); });
    $$('[data-pf-md]', el).forEach(b => {
      b.onclick = () => {
        const s = all.find(x => x.id === b.dataset.pfMd);
        if (!s) return;
        const script = { title: s.title, logline: s.logline || '', outlineRaw: s.outlineRaw || '', topic: s.topic || null };
        download((s.title || '作品') + '_作品集单篇.md',
          buildCreationMarkdown({ work: s, script, declaration: s.declaration || '' }),
          'text/markdown;charset=utf-8');
      };
    });
  };

  $$('[data-pf]', body).forEach(b => {
    b.onclick = () => {
      pf = b.dataset.pf;
      $$('[data-pf]', body).forEach(x => x.classList.toggle('btn-primary', x === b));
      paint();
    };
  });
  const reviewInput = $('#importReview', body);
  if (reviewInput) {
    reviewInput.onchange = async () => {
      const files = Array.from(reviewInput.files || []);
      if (!files.length) return;
      let adds = 0, updates = 0, skipped = 0;
      for (const f of files) {
        if (f.size > 5 * 1024 * 1024) { skipped++; continue; }
        try {
          const payload = JSON.parse(await f.text());
          const r = importReviewPackage(payload);
          adds += r.adds; updates += r.updates; skipped += r.skipped;
        } catch { skipped++; }
      }
      reviewInput.value = '';
      toast(`审阅包导入：更新 ${updates} 份${adds ? `，新增 ${adds} 份` : ''}${skipped ? `，跳过 ${skipped} 项` : ''}`);
      render(root, 'folio');
    };
  }

  $('#folioExport', body).onclick = () => {
    if (!current.length) { toast('当前没有可导出的作品', 'warn'); return; }
    const first = current[0] || {};
    download('创作作品集_' + (first.author || '学生') + '.md',
      buildPortfolioMarkdown(current, { author: first.author || '', className: first.className || '' }),
      'text/markdown;charset=utf-8');
    toast('作品集已导出，可直接给老师或展映用');
  };
  paint();
}

function charsOf(script) {
  return bodyChars(script);
}
