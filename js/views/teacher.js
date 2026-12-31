/**
 * 教师端 · 创作过程审阅。
 *
 * 老师要看见的三件事：
 *   ① 原创占比 / AI 使用占比 —— 事实统计，不是原创性判决
 *   ② 不同版本的修改痕迹 —— 每次保存自动留的时间线
 *   ③ 批改权 —— 分数、评语、退回，全部由老师填，系统不自动评分
 *
 * 数据只在本机。学生端看不到别人的提交，也看不到别人的过程证据。
 */
import { MINTAI_ITEMS, MINTAI_DOMAINS } from '../mintai-kb.js';
import { listTasks, createTask, deleteTask, listSubs, gradeWork, removeSub, annotateVersion, importSubmissions } from '../creation-task.js';
import { esc, $, $$, toast, download, fmtDate, relTime, confirmDialog, openModal } from '../ui.js';
import { buildClassReviewMarkdown, buildReviewReportHtml, hashWork } from '../export-package.js';
import { renderDiffHtml, renderProcessSvg, renderContributionBarHtml } from '../version-diff.js';
import { hasDemoData, loadDemoCase, clearDemoCase } from '../demo-case.js';
import { renderClassDashboardHtml, buildClassCsv } from '../teacher-analytics.js';
import { trackEvent } from '../usage-telemetry.js';

export const TITLE = '教师端';
export const SUBTITLE = '布置创作任务 · 查看过程记录 · 批改，分数由老师填写';

let selected = '';
let filterClass = '';
let filterTask = '';

export function mount(root) {
  filterClass = '';
  filterTask = '';
  render(root);
}

function render(root) {
  const tasks = listTasks();
  const allSubs = listSubs();
  const classNames = [...new Set(allSubs.map(s => s.className).filter(Boolean))];
  const inScope = allSubs.filter(s => !filterClass || s.className === filterClass);
  // 学生也可能不接任务、直接从题材库选题创作——这些提交不能凭空消失
  const scoped = inScope.filter(s => !filterTask || (filterTask === '__none' ? !s.taskId : s.taskId === filterTask));
  const gradedN = scoped.filter(s => s.score != null).length;
  const orphans = scoped.filter(s => !s.taskId);
  const shownTasks = filterTask === '__none' ? [] : tasks.filter(t => !filterTask || t.id === filterTask);
  const demoOn = hasDemoData();
  root.innerHTML = `
    <div class="notice info" style="margin-bottom:14px;line-height:1.8">
      <div class="row-between" style="gap:10px;flex-wrap:wrap">
        <div><b>这里看的是过程材料</b>：原创占比、AI 占比来自工具自动记录，只说明哪些内容学生自己写、哪些用了 AI 建议；修改痕迹是每次保存的时间线。系统不打分、不排名，分数和评语由老师填写。</div>
        <div class="row" style="gap:6px">
          ${demoOn ? '<button class="btn btn-sm" id="btnClearDemoTeacher">清除演示样本</button>' : '<button class="btn btn-sm" id="btnLoadDemoTeacher">加载教学示范案例（演示样本）</button>'}
        </div>
      </div>
    </div>
    <section class="card">
      <div class="card-h"><div class="card-t">布置创作任务</div><span class="small muted">从福建题材里挑一个，学生接任务时自动带过去</span></div>
      <div class="card-b">
        <div class="row" style="gap:10px;flex-wrap:wrap">
          <input class="input" id="tTitle" placeholder="任务名，例：古田会议旧址 · 三场戏" style="flex:1;min-width:220px" />
          <select class="input" id="tTopic" style="width:auto;min-width:180px">
            <option value="">不限题材</option>
            ${MINTAI_ITEMS.filter(i => /古田|长征|红色|革命/.test(i.name + i.one) || ['opera', 'heritage', 'folk'].includes(i.domain))
              .slice(0, 40).map(i => `<option value="${esc(i.id)}">${esc(i.name)} · ${esc((MINTAI_DOMAINS.find(d => d.id === i.domain) || {}).name || '')}</option>`).join('')}
          </select>
          <input class="input" id="tMin" type="number" min="0" value="300" style="width:110px" title="最少字数" />
          <button class="btn btn-sm btn-primary" id="tCreate">布置</button>
        </div>
        <div class="field" style="margin-top:10px"><label class="field-label">创作要求</label>
          <input class="input" id="tBrief" placeholder="例：必须有一次价值转折；台词不许直给；拍摄清单要写场地" /></div>
      </div>
    </section>

    <section class="card mt-18">
      <div class="card-h"><div class="card-t">任务与提交</div><span class="small muted">点一份提交，看过程</span></div>
      <div class="card-b">
        <div class="row" id="teacherFilters" style="gap:8px;flex-wrap:wrap;margin-bottom:12px">
          <select class="input" id="fClass" style="width:auto;min-width:140px">
            <option value="">全部班级</option>
            ${classNames.map(c => `<option value="${esc(c)}" ${c === filterClass ? 'selected' : ''}>${esc(c)}</option>`).join('')}
          </select>
          <select class="input" id="fTask" style="width:auto;min-width:170px">
            <option value="">全部任务</option>
            ${tasks.map(t => `<option value="${esc(t.id)}" ${t.id === filterTask ? 'selected' : ''}>${esc(t.title)}</option>`).join('')}
            <option value="__none" ${filterTask === '__none' ? 'selected' : ''}>未指定任务</option>
          </select>
          <button class="btn btn-sm btn-primary" id="exportClass">导出班级审阅汇总（MD）</button>
          <button class="btn btn-sm" id="exportClassCsv">导出班级成绩统计（CSV）</button>
          <button class="btn btn-sm" id="exportClassJson">导出班级审阅包（JSON）</button>
          <label class="btn btn-sm" style="margin:0">导入学生提交包
            <input type="file" id="importSubs" accept=".json,application/json" multiple style="display:none" />
          </label>
          <span class="small muted" style="align-self:center">当前 ${scoped.length} 份 · 已批改 ${gradedN} 份</span>
        </div>

        ${renderClassDashboardHtml(scoped, esc)}

        <div class="dropzone-box" id="subDropzone">
          <div class="small"><b>批量导入学生提交包</b>：把全班同学发来的多个 <code>_提交包.json</code> 或 <code>_创作包.json</code> 直接拖进虚线框（或点上方「导入学生提交包」多选），自动按作品去重并校验完整性指纹。</div>
        </div>
        ${shownTasks.length ? shownTasks.map(t => {
          const subs = scoped.filter(s => s.taskId === t.id);
          return `<div style="padding:10px 0;border-bottom:1px solid var(--line,#eee)">
            <div class="row-between" style="gap:10px;flex-wrap:wrap">
              <div><b>${esc(t.title)}</b> <span class="small muted">· ${esc(t.topicName || '不限题材')} · ${subs.length} 份提交</span>
                <div class="small muted" style="margin-top:3px">${esc(t.brief || '')}</div></div>
              <button class="btn btn-sm" data-deltask="${esc(t.id)}">删任务</button>
            </div>
            ${subs.length ? `<div style="margin-top:8px">${subs.map(s => `
              <div class="row-between" style="padding:7px 8px;background:var(--bg-soft,#f8f8f6);border-radius:8px;margin-bottom:6px;gap:10px;flex-wrap:wrap">
                <button class="btn btn-sm ${selected === s.id ? 'btn-primary' : ''}" data-open="${esc(s.id)}" style="text-align:left">
                  ${esc(s.author || '未署名')} · ${esc(s.title)} · ${s.chars} 字 · 原创 ${s.ledger ? s.ledger.humanPct : '—'}% / AI ${s.ledger ? s.ledger.aiPct : '—'}% · ${s.score == null ? '待批改' : '已批改 ' + s.score}
                </button>
                <span class="small muted">${relTime(s.at)}</span>
              </div>`).join('')}</div>` : '<div class="small muted" style="margin-top:6px">还没有提交</div>'}
          </div>`;
        }).join('') : `<div class="empty"><div class="empty-t">${filterTask || filterClass ? '当前筛选下没有任务' : '还没有任务'}</div><div class="small muted">${filterTask || filterClass ? '换个班级或任务筛选看看。' : '在上面布置一个，学生端就能接到。'}</div></div>`}
        ${orphans.length ? `<div style="margin-top:14px;padding-top:12px;border-top:1px dashed var(--line,#ddd)">
          <b>未指定任务的提交</b> <span class="small muted">· 学生直接从题材库选题创作</span>
          ${orphans.map(s => `
            <div class="row-between" style="padding:7px 8px;background:var(--bg-soft,#f8f8f6);border-radius:8px;margin-top:6px;gap:10px;flex-wrap:wrap">
              <button class="btn btn-sm ${selected === s.id ? 'btn-primary' : ''}" data-open="${esc(s.id)}" style="text-align:left">
                ${esc(s.author || '未署名')} · ${esc(s.title)} · ${s.chars} 字 · 原创 ${s.ledger ? s.ledger.humanPct : '—'}% / AI ${s.ledger ? s.ledger.aiPct : '—'}% · ${s.score == null ? '待批改' : '已批改 ' + s.score}
              </button>
              <span class="small muted">${relTime(s.at)}</span>
            </div>`).join('')}
        </div>` : ''}
      </div>
    </section>

    <div id="reviewBox"></div>`;

  $('#tCreate', root).onclick = () => {
    const title = $('#tTitle', root).value.trim();
    if (!title) { toast('给任务起个名字', 'warn'); return; }
    const item = MINTAI_ITEMS.find(i => i.id === $('#tTopic', root).value);
    createTask({
      title,
      brief: $('#tBrief', root).value.trim(),
      topicId: item ? item.id : '',
      topicName: item ? item.name : '',
      minChars: Number($('#tMin', root).value) || 0
    });
    toast('任务已布置，学生端「接任务」能看到');
    render(root);
  };
  $('#fClass', root).onchange = e => { filterClass = e.target.value; render(root); };
  $('#fTask', root).onchange = e => { filterTask = e.target.value; render(root); };
  const btnLoadDemo = $('#btnLoadDemoTeacher', root);
  if (btnLoadDemo) {
    btnLoadDemo.onclick = async () => {
      await loadDemoCase();
      filterClass = '';
      filterTask = '';
      toast('已加载教学示范案例（演示样本，非真实学生数据）');
      render(root);
    };
  }
  const btnClearDemo = $('#btnClearDemoTeacher', root);
  if (btnClearDemo) {
    btnClearDemo.onclick = async () => {
      await clearDemoCase();
      selected = '';
      toast('已清除演示样本，保留你的真实创作记录');
      render(root);
    };
  }
  $('#exportClass', root).onclick = () => {
    if (!scoped.length) { toast('当前筛选下没有提交', 'warn'); return; }
    const tName = filterTask === '__none' ? '未指定任务' : (tasks.find(t => t.id === filterTask) || {}).title || '全部';
    download('班级审阅汇总_' + (filterClass || '全部班级') + '.md',
      buildClassReviewMarkdown(scoped, { className: filterClass || '全部', taskName: tName }),
      'text/markdown;charset=utf-8');
    toast('班级审阅汇总已导出');
  };
  $('#exportClassCsv', root).onclick = () => {
    if (!scoped.length) { toast('当前筛选下没有提交', 'warn'); return; }
    trackEvent('teacher_csv');
    download('班级成绩与过程统计_' + (filterClass || '全部班级') + '.csv', buildClassCsv(scoped), 'text/csv;charset=utf-8');
    toast('班级成绩统计 CSV 已导出（Excel / WPS 可直接打开）');
  };
  $('#exportClassJson', root).onclick = () => {
    if (!scoped.length) { toast('当前筛选下没有提交', 'warn'); return; }
    download('班级审阅包_' + (filterClass || '全部班级') + '.json', JSON.stringify({
      kind: 'juzuo-review',
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      note: '发给学生，在「作品集 → 导入老师审阅包」导入；只更新对应提交的批注/评分/评语，不改正文。',
      works: scoped
    }, null, 2), 'application/json');
    toast('班级审阅包已导出');
  };
  const handleBatchFiles = async (fileList) => {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    let adds = 0, updates = 0, skipped = 0, badHash = 0;
    for (const f of files) {
      if (f.size > 5 * 1024 * 1024) { skipped++; continue; }
      try {
        const payload = JSON.parse(await f.text());
        const r = importSubmissions(payload);
        adds += r.adds; updates += r.updates; skipped += r.skipped;
        if (payload && payload.integrity && payload.work && hashWork(payload.work) !== payload.integrity) badHash++;
      } catch { skipped++; }
    }
    trackEvent('teacher_import');
    selected = '';
    toast(`提交包导入：新增 ${adds} 份${updates ? `，更新 ${updates} 份` : ''}${badHash ? `，校验异常 ${badHash} 份` : ''}${skipped ? `，跳过 ${skipped} 项` : ''}`);
    render(root);
  };
  const impSubs = $('#importSubs', root);
  if (impSubs) {
    impSubs.onchange = async () => {
      await handleBatchFiles(impSubs.files);
      impSubs.value = '';
    };
  }
  const dz = $('#subDropzone', root);
  if (dz) {
    dz.ondragover = e => { e.preventDefault(); dz.classList.add('is-over'); };
    dz.ondragleave = () => dz.classList.remove('is-over');
    dz.ondrop = async e => {
      e.preventDefault();
      dz.classList.remove('is-over');
      await handleBatchFiles(e.dataTransfer && e.dataTransfer.files);
    };
  }
  $$('[data-deltask]', root).forEach(b => {
    b.onclick = async () => {
      if (await confirmDialog({ title: '删除任务', message: '这个任务和它的提交都会删掉，确定吗？', danger: true })) {
        deleteTask(b.dataset.deltask);
        render(root);
      }
    };
  });
  $$('[data-open]', root).forEach(b => {
    b.onclick = () => { selected = b.dataset.open; render(root); reviewView($('#reviewBox', root), root); };
  });

  if (selected) {
    const all = listSubs();
    if (all.some(s => s.id === selected)) reviewView($('#reviewBox', root), root);
    else selected = '';
  }
}

function reviewView(box, root) {
  const s = listSubs().find(x => x.id === selected);
  if (!s) { box.innerHTML = ''; return; }
  const led = s.ledger || {};
  const ev = s.evidence || {};
  const trace = Array.isArray(ev.trace) ? ev.trace : [];
  const flags = Array.isArray(ev.flags) ? ev.flags : [];
  const versions = Array.isArray(s.versions) ? s.versions : [];
  const annotations = s.annotations && typeof s.annotations === 'object' ? s.annotations : {};

  box.innerHTML = `
    <section class="card mt-18">
      <div class="card-h"><div class="card-t">审阅 · ${esc(s.author)} 的《${esc(s.title)}》</div>
        <span class="small muted">提交于 ${fmtDate(s.at, true)}</span></div>
      <div class="card-b">
        <div class="row" style="gap:12px;flex-wrap:wrap;margin-bottom:14px">
          <div class="card" style="flex:1;min-width:150px;box-shadow:none"><div class="card-b">
            <div class="small muted">正文</div><div style="font-size:22px;font-weight:700">${s.chars} <span class="small">字</span></div></div></div>
          <div class="card" style="flex:1;min-width:150px;box-shadow:none"><div class="card-b">
            <div class="small muted">原创 / AI 直接采用</div><div style="font-size:22px;font-weight:700">${led.humanPct == null ? '—' : led.humanPct + '%'} <span class="small">/ ${led.aiPct == null ? '—' : led.aiPct + '%'}</span></div></div></div>
          <div class="card" style="flex:1;min-width:150px;box-shadow:none"><div class="card-b">
            <div class="small muted">过程快照</div><div style="font-size:22px;font-weight:700">${ev.stats ? ev.stats.snapshots : 0} <span class="small">次 / ${ev.stats ? ev.stats.sessions : 0} 轮</span></div></div></div>
        </div>

        <div class="teacher-viz-grid" style="margin-bottom:12px">
          ${renderContributionBarHtml(led)}
          ${renderProcessSvg(trace, versions)}
        </div>

        ${s.integrity ? `<div class="small" style="margin:-4px 0 10px;color:${s.integrityOk === false ? '#b3261e' : '#1b6e3c'}">提交包完整性：${s.integrityOk === false ? '校验未通过（文件可能在传递中被改动或损坏，请向学生确认）' : '校验通过（只防传递损坏，不等于原创性判定）'}</div>` : ''}

        <details open style="margin-bottom:12px">
          <summary style="cursor:pointer;padding:8px 0"><b>修改痕迹（自动记录，学生不可编辑）</b></summary>
          <div class="small" style="line-height:1.9;margin-top:6px">
            ${trace.length ? trace.slice().reverse().map(r => `
              <div>${fmtDate(r.at, true)} · ${r.chars} 字 · <span style="color:${r.delta < 0 ? '#b3261e' : '#1b6e3c'}">${r.delta > 0 ? '+' : ''}${r.delta || 0}</span>${r.newSession ? ' · 新一轮' : ''}</div>`).join('') : '<div class="muted">这份提交没有过程快照</div>'}
          </div>
          <div class="small muted" style="margin-top:8px">${esc(ev.summary || '')} ${flags.length ? '｜提示：' + flags.map(f => esc(f.text)).join('；') : ''}</div>
        </details>

        <details open style="margin-bottom:12px">
          <summary style="cursor:pointer;padding:8px 0"><b>版本正文与逐版差异</b> <span class="small muted">· ${versions.length} 版，点开看每一版写了什么</span></summary>
          ${versions.length >= 2 ? `<div class="row" style="gap:8px;flex-wrap:wrap;margin:6px 0 10px">
            <button class="btn btn-sm" id="btnCompareVers">对比版本差异（红绿 Diff）</button>
          </div>` : ''}
          <div class="small" style="margin-top:6px">
            ${versions.length ? versions.map((v, i) => `
              <div class="row-between" style="padding:5px 0;border-bottom:1px solid var(--line,#eee)">
                <span>第 ${i + 1} 版 · ${fmtDate(v.at, true)} · ${v.chars || 0} 字${v.decision ? ' · 有决策说明' : ''}${annotations[i] ? ' · 有批注' : ''}</span>
                <button class="btn btn-sm" data-ver="${i}">看正文与批注</button>
              </div>`).join('') : '<div class="muted">这份提交没有保存版本正文</div>'}
          </div>
        </details>

        <details style="margin-bottom:12px">
          <summary style="cursor:pointer;padding:8px 0"><b>AI 使用明细</b></summary>
          <div class="small" style="line-height:1.9;margin-top:6px">
            AI 调用 ${led.calls || 0} 次 · 直接采用 ${led.aiDirectChars || 0} 字 · 改写后采用 ${led.aiPartialChars || 0} 字 · 未采纳 ${led.aiRejectedChars || 0} 字
          </div>
          <div class="small" style="white-space:pre-wrap;line-height:1.8;margin-top:6px">${esc(s.declaration || '（无声明）')}</div>
        </details>

        <details>
          <summary style="cursor:pointer;padding:8px 0"><b>作品正文</b></summary>
          <div class="small" style="white-space:pre-wrap;line-height:1.9;max-height:360px;overflow:auto;margin-top:6px">${esc(s.text || '')}</div>
        </details>

        <div class="row" style="gap:8px;flex-wrap:wrap;margin-top:14px">
          <input class="input" id="rvScore" type="number" min="0" max="100" placeholder="分数（老师填）" value="${s.score == null ? '' : s.score}" style="width:150px" />
          <input class="input" id="rvComment" placeholder="评语" value="${esc(s.comment || '')}" style="flex:1;min-width:220px" />
          <button class="btn btn-sm btn-primary" id="rvSave">保存批改</button>
          <button class="btn btn-sm" id="rvReturn">退回重写</button>
          <button class="btn btn-sm" id="rvExport">导出审阅包</button>
          <button class="btn btn-sm" id="rvHtml">导出审阅单（HTML）</button>
        </div>
      </div>
    </section>`;

  const cmpBtn = $('#btnCompareVers', box);
  if (cmpBtn && versions.length >= 2) {
    cmpBtn.onclick = () => {
      let idxA = Math.max(0, versions.length - 2);
      let idxB = versions.length - 1;
      const m = openModal({
        title: `逐版修改对比 · 《${s.title}》`,
        body: `<div class="row" style="gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:10px">
            <select class="input" id="diffVerA" style="width:auto">${versions.map((v, i) => `<option value="${i}" ${i === idxA ? 'selected' : ''}>第 ${i + 1} 版（${v.chars || 0} 字）</option>`).join('')}</select>
            <span class="small muted">→</span>
            <select class="input" id="diffVerB" style="width:auto">${versions.map((v, i) => `<option value="${i}" ${i === idxB ? 'selected' : ''}>第 ${i + 1} 版（${v.chars || 0} 字）</option>`).join('')}</select>
          </div>
          <div id="diffViewBody">${renderDiffHtml(versions[idxA].text || '', versions[idxB].text || '', esc)}</div>`,
        width: 740
      });
      const repaintDiff = () => {
        const a = Number($('#diffVerA', m.el || document).value);
        const b = Number($('#diffVerB', m.el || document).value);
        $('#diffViewBody', m.el || document).innerHTML = renderDiffHtml(versions[a]?.text || '', versions[b]?.text || '', esc);
      };
      $('#diffVerA', m.el || document).onchange = repaintDiff;
      $('#diffVerB', m.el || document).onchange = repaintDiff;
    };
  }

  $$('[data-ver]', box).forEach(b => {
    b.onclick = () => {
      const i = Number(b.dataset.ver);
      const v = versions[i];
      if (!v) return;
      const m = openModal({
        title: `第 ${i + 1} 版 · ${fmtDate(v.at, true)}`,
        body: `<div class="small" style="white-space:pre-wrap;line-height:1.8;padding:10px;background:var(--bg-soft,#f8f8f6);border-radius:8px">
            <b>学生的决策说明</b>：${v.decision ? esc(v.decision) : '（这一版没写）'}
          </div>
          <div class="small" style="white-space:pre-wrap;line-height:1.9;max-height:48vh;overflow:auto;margin-top:10px">${esc(v.text || '')}</div>
          <div class="field" style="margin-top:12px"><label class="field-label">我对这一版的批注（只写在这里，不改学生正文）</label>
            <textarea class="textarea" id="annText" rows="3" placeholder="例：阿禾的迟疑可以写成动作，不要直说">${esc(annotations[i] || '')}</textarea></div>`,
        footer: `<button class="btn btn-sm" id="annClose">关闭</button><button class="btn btn-sm btn-primary" id="annSave">保存批注</button>`,
        width: 700
      });
      $('#annClose', m.el || document).onclick = () => m.close?.();
      $('#annSave', m.el || document).onclick = () => {
        annotateVersion(s.id, i, $('#annText', m.el || document).value);
        m.close?.();
        toast('批注已存进这份提交');
        reviewView(box, root);
      };
    };
  });

  $('#rvSave', box).onclick = () => {
    const score = $('#rvScore', box).value.trim();
    gradeWork(s.id, { score: score === '' ? null : Number(score), comment: $('#rvComment', box).value, returned: false });
    trackEvent('teacher_review');
    toast('批改已保存');
    render(root);
  };
  $('#rvReturn', box).onclick = () => {
    gradeWork(s.id, { comment: $('#rvComment', box).value, returned: true });
    toast('已退回，学生可重新提交');
    render(root);
  };
  $('#rvExport', box).onclick = () => {
    download((s.author || '学生') + '_' + (s.title || '作品') + '_审阅包.json', JSON.stringify({
      kind: 'juzuo-review',
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      note: '发回给学生，在「作品集 → 导入老师审阅包」导入；只更新批注/评分/评语，不改正文。',
      work: s,
      integrity: hashWork(s)
    }, null, 2), 'application/json');
  };
  $('#rvHtml', box).onclick = () => {
    download((s.author || '学生') + '_' + (s.title || '作品') + '_教学审阅单.html', buildReviewReportHtml(s), 'text/html;charset=utf-8');
    toast('教学审阅单已导出，浏览器打开可打印或存为 PDF');
  };
}
