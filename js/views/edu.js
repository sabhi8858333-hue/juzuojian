/**
 * 教学中心 —— 教师端 + 学生端双端入口。
 *
 * 参考学习通形态：
 *   教师端：建课、发布任务、批改评价、学情查看、AI 使用查看
 *   学生端：按阶段学习、完成训练任务、提交、查看批改反馈
 *
 * 权限隔离的落地点（不是 UI 隐藏，是数据不返回）：
 *   - 学生端调用 stripForStudent()，拿不到 evidence 与 aiLedger
 *   - 教师端调用 classReport() / getSubmissionForTeacher()，要过 requirePerm
 *
 * 阶段命名沿用福建艺术职业学院戏剧影视表演专业的分阶命名法，
 * 学生和老师都不用重新学一套说法。
 */
import {
  ROLES, STAGES, stageById, role, setRole, isTeacher, requirePerm,
  createCourse, listCourses, deleteCourse,
  publishTask, listTasks, getTask, deleteTask,
  submit, listSubmissions, grade, stripForStudent, getSubmissionForTeacher,
  log, listLogs, enterPage, leavePage, gradeQuiz, classReport
} from '../edu.js';
import { RESOURCES, KIND_LABEL, resourceCounts, resourcesOf, resourcesForAbility, seenIds, markSeen, seenCount,
  quizOf, quizPassedIds, markQuizPassed, recommendedNext } from '../course-resources.js';
import { STAGE_GATE, STAGE_ORDER, checkStage, myGrowth, growthReport, containsVerdict, abilityRadar } from '../growth.js';
import { currentTrack, setTrack, TRACKS, loadHistory, DIMS } from '../placement.js';
import { esc, $, $$, toast, confirmDialog } from '../ui.js';

export const TITLE = '教学中心';
export const SUBTITLE = '教师开课布置批改 · 学生按阶段学习训练';

const KINDS = ['写作', '分镜', '表演', '编导', '做题'];

/* ───────────────────────── 入口 ───────────────────────── */

export function mount(root) {
  render(root);
}

function render(root) {
  const r = role();
  root.innerHTML = `
    <div style="max-width:980px">
      <div class="row-between" style="margin-bottom:14px;flex-wrap:wrap;gap:10px">
        <div class="seg" id="eduRoleSeg">
          <button class="seg-btn ${r === 'teacher' ? 'on' : ''}" data-r="teacher">教师端</button>
          <button class="seg-btn ${r === 'student' ? 'on' : ''}" data-r="student">学生端</button>
        </div>
        <span class="small muted">当前身份：<b>${esc(ROLES[r].label)}</b>
          ${r === 'student' ? '（看不到其他同学的数据，也看不到 AI 使用检测结论）' : ''}</span>
      </div>
      <div id="eduBody"></div>
    </div>`;

  $$('#eduRoleSeg [data-r]', root).forEach(b => {
    b.onclick = () => {
      setRole(b.dataset.r);
      log('switch_role', { to: b.dataset.r });
      render(root);
    };
  });

  const body = $('#eduBody', root);
  if (r === 'teacher') teacherView(body);
  else studentView(body);
}

/* ───────────────────────── 教师端 ───────────────────────── */

async function teacherView(root) {
  const courses = await listCourses();
  let cid = courses[0] ? courses[0].id : '';

  root.innerHTML = `
    <div class="notice info" style="margin-bottom:14px;line-height:1.8">
      <b>这个平台是教学用的创作训练工具</b>：老师布置任务 → 学生按阶段创作（全程留过程证据）→ 老师看证据、自己打分。<br>
      <b>AI 的角色</b>：只在学生卡住时给提示和诊断，<b>不替学生写正文，也不替老师批改</b>。分数和评语始终由老师填。
    </div>
    <section class="card">
      <div class="card-h"><div class="card-t">课程</div><span class="small muted">一门课对应一个专业方向</span></div>
      <div class="card-b">
        <div class="row" style="gap:8px;flex-wrap:wrap;margin-bottom:10px">
          <input class="input" id="cTitle" placeholder="课程名，例：影视编导·导演基础" style="flex:1;min-width:200px">
          <input class="input" id="cMajor" placeholder="专业" value="影视编导" style="width:140px">
          <input class="input" id="cGrade" placeholder="年级" style="width:100px">
          <button class="btn btn-primary" id="cCreate">建课</button>
        </div>
        <div id="cList"></div>
      </div>
    </section>

    <section class="card">
      <div class="card-h"><div class="card-t">发布任务</div><span class="small muted">任务挂到阶段上，学生按阶段推进 · <b>发布后 AI 不自动批改，评分由老师填</b></span></div>
      <div class="card-b">
        <div class="row" style="gap:8px;flex-wrap:wrap;margin-bottom:8px">
          <select class="select" id="tCourse" style="min-width:180px"></select>
          <select class="select" id="tStage" style="width:150px">
            ${STAGES.map(s => `<option value="${s.id}">${s.id} ${esc(s.name)}</option>`).join('')}
          </select>
          <select class="select" id="tKind" style="width:110px">
            ${KINDS.map(k => `<option value="${k}">${k}</option>`).join('')}
          </select>
        </div>
        <div class="field"><label class="field-label">任务标题</label>
          <input class="input" id="tTitle" placeholder="例：写一场「口是心非」的送别戏"></div>
        <div class="field"><label class="field-label">要求</label>
          <textarea class="textarea" id="tReq" rows="2" placeholder="例：必须有一次价值转折；台词不许直给"></textarea></div>
        <div class="row" style="gap:12px;flex-wrap:wrap">
          <div class="field" style="width:110px"><label class="field-label">最少字数</label>
            <input class="input" id="tMin" type="number" min="0" value="300"></div>
          <div class="field" style="width:150px"><label class="field-label">截止（可选）</label>
            <input class="input" id="tDue" type="date"></div>
          <div class="field" style="width:160px"><label class="field-label">指定素材板块（可选）</label>
            <input class="input" id="tTheme" placeholder="例：闽台精神"></div>
        </div>
        <div class="field">
          <label class="field-label">提交要求</label>
          <div class="row" style="gap:16px;flex-wrap:wrap">
            <label class="small"><input type="checkbox" id="tTrace" checked> 至少 3 次过程记录</label>
            <label class="small"><input type="checkbox" id="tDeclare" checked> 必须附 AI 使用声明</label>
            <label class="small"><input type="checkbox" id="tPledge" checked> 必须勾原创承诺</label>
          </div>
        </div>
        <button class="btn btn-primary" id="tPublish">发布任务</button>
      </div>
    </section>

    <section class="card">
      <div class="card-h"><div class="card-t">学情与 AI 使用</div>
        <span class="small muted">只有教师能看到这一块</span></div>
      <div class="card-b" id="tReport"></div>
    </section>`;

  const cList = $('#cList', root);
  const tCourse = $('#tCourse', root);

  function renderCourses() {
    cList.innerHTML = courses.length
      ? courses.map(c => `<div class="row-between" style="padding:6px 0;border-bottom:1px solid var(--line,#eee)">
          <span><b>${esc(c.title)}</b> <span class="small muted">${esc(c.major)}${c.grade ? ' · ' + esc(c.grade) : ''}</span></span>
          <button class="btn btn-sm btn-ghost" data-del="${c.id}">删除</button>
        </div>`).join('')
      : '<div class="small muted">还没有课程。先建一门。</div>';
    tCourse.innerHTML = courses.length
      ? courses.map(c => `<option value="${c.id}">${esc(c.title)}</option>`).join('')
      : '<option value="">先建课</option>';
    $$('[data-del]', cList).forEach(b => {
      b.onclick = async () => {
        if (!(await confirmDialog({ title: '删除课程', message: '连同任务与提交一起删除？', danger: true }))) return;
        await deleteCourse(b.dataset.del);
        toast('已删除', 'ok');
        teacherView(root);
      };
    });
  }
  renderCourses();

  $('#cCreate', root).onclick = async () => {
    const title = ($('#cTitle', root).value || '').trim();
    if (!title) { toast('课程名要写', 'warn'); return; }
    await createCourse({
      title,
      major: ($('#cMajor', root).value || '').trim(),
      grade: ($('#cGrade', root).value || '').trim()
    });
    toast('课程已建', 'ok');
    teacherView(root);
  };

  $('#tPublish', root).onclick = async () => {
    const title = ($('#tTitle', root).value || '').trim();
    const courseId = tCourse.value;
    if (!courseId) { toast('先建课', 'warn'); return; }
    if (!title) { toast('任务标题要写', 'warn'); return; }
    await publishTask({
      courseId,
      stageId: $('#tStage', root).value,
      kind: $('#tKind', root).value,
      title,
      req: ($('#tReq', root).value || '').trim(),
      minWords: Number($('#tMin', root).value) || 0,
      due: ($('#tDue', root).value || '').trim(),
      theme: ($('#tTheme', root).value || '').trim(),
      needTrace: $('#tTrace', root).checked,
      needDeclare: $('#tDeclare', root).checked,
      needPledge: $('#tPledge', root).checked
    });
    toast('任务已发布', 'ok');
    $('#tTitle', root).value = '';
    $('#tReq', root).value = '';
    renderTasks();
  };

  const reportBox = $('#tReport', root);

  async function renderTasks() {
    cid = tCourse.value || cid;
    const tasks = await listTasks(cid);
    const subs = await listSubmissions();

    const html = tasks.map(t => {
      const mine = subs.filter(s => s.taskId === t.id);
      const st = stageById(t.stageId);
      return `<div style="border:1px solid var(--line,#ddd);border-radius:10px;padding:10px 12px;margin-bottom:10px">
        <div class="row-between">
          <b>${esc(t.title)}</b>
          <span class="small muted">${t.stageId} ${esc(st ? st.name : '')} · ${esc(t.kind)} · 收到 ${mine.length} 份</span>
        </div>
        <div class="small muted" style="margin:4px 0">${esc(t.req || '无特殊要求')}${t.theme ? ' · 指定板块：' + esc(t.theme) : ''}</div>
        ${mine.length ? `<div class="small" style="margin-top:6px">${mine.map(s => {
          const lv = s.evidence && s.evidence.level;
          const badge = !lv ? '<span class="muted">无过程记录</span>'
            : lv === 'ok' ? '<span style="color:var(--ok,#3a7)">过程连续</span>'
            : lv === 'attention' ? '<span style="color:var(--warn,#c80)">过程待核实</span>'
            : '<span style="color:var(--danger,#c44)">过程存疑</span>';
          const g = s.grade ? (s.grade.returned ? '已退回' : s.grade.score + ' 分') : '待批';
          return `${esc(s.student)} · ${s.words} 字 · ${badge} · ${g}
            <button class="btn btn-sm" data-grade="${s.id}" style="margin-left:6px">批改</button>`;
        }).join('<br>')}</div>` : '<div class="small muted" style="margin-top:6px">还没有提交</div>'}
      </div>`;
    }).join('');

    // 学情预警：只给事实不下结论（「AI 是镜子，不是尺子」）
    let rep = null;
    try { rep = await classReport(cid); } catch { /* 没权限或没数据就跳过 */ }
    const alertHtml = rep && rep.alerts && rep.alerts.length ? `
      <div style="margin-bottom:12px">
        <div class="small" style="margin-bottom:6px"><b>需要看一眼的</b>
          <span class="muted"> · 这些是可核对的事实，怎么处理由你判断</span></div>
        ${rep.alerts.slice(0, 12).map(a => `
          <div style="padding:8px 10px;border-left:3px solid ${a.level === 'info' ? 'var(--accent,#5a7)' : 'var(--warn,#c80)'};
                      background:var(--bg-soft,#f7f8fa);border-radius:0 8px 8px 0;margin-bottom:6px;
                      font-size:13px;line-height:1.7">${esc(a.text)}</div>`).join('')}
        ${rep.alerts.length > 12 ? `<div class="small muted">还有 ${rep.alerts.length - 12} 条，批改时逐份看</div>` : ''}
      </div>` : '';

    reportBox.innerHTML = `
      ${alertHtml}
      ${tasks.length ? html : '<div class="small muted">这门课还没有任务。</div>'}
      <div id="gradeBox"></div>`;

    $$('[data-grade]', reportBox).forEach(b => {
      b.onclick = () => openGrade(b.dataset.grade, root);
    });
  }

  tCourse.onchange = renderTasks;
  await renderTasks();
}

/** 批改面板：教师能看到完整证据链与 AI 台账 */
async function openGrade(subId, root) {
  let s;
  try {
    s = await getSubmissionForTeacher(subId);
  } catch (e) {
    toast(e.message, 'warn');
    return;
  }
  if (!s) { toast('提交不存在', 'warn'); return; }
  const task = await getTask(s.taskId);
  const ev = s.evidence;
  const box = $('#gradeBox', root);
  if (!box) return;

  const ledger = (s.aiLedger || []).slice(0, 30);
  let simLog = [];
  try {
    const logs = await listLogs(s.student);
    simLog = logs.filter(l => l.action === 'sim_decision' || l.action === 'sim_done').slice(0, 40);
  } catch { /* 日志读不到不影响批改 */ }
  box.innerHTML = `
    <div class="card" style="margin-top:12px"><div class="card-b">
      <div class="row-between" style="margin-bottom:8px">
        <b>批改：${esc(s.student)} · ${esc(task ? task.title : '')}</b>
        <button class="btn btn-sm btn-ghost" id="gClose">收起</button>
      </div>

      <div style="border-left:3px solid var(--line,#ddd);background:var(--bg-soft,#f7f8fa);padding:8px 10px;border-radius:6px;margin-bottom:10px">
        <div class="small"><b>过程核验（仅教师可见）</b></div>
        <div class="small">${ev ? esc(ev.summary || '') : '无过程记录'}</div>
        ${ev && (ev.flags || []).length ? `<ul class="small" style="margin:4px 0 0 18px">${ev.flags.map(f => `<li>${esc(f.text)}</li>`).join('')}</ul>` : ''}
        <div class="small muted" style="margin-top:4px">
          AI 调用 ${ledger.length} 次 · ${s.declared ? '已附声明' : '未附声明'} · ${s.pledged ? '已勾原创承诺' : '未勾原创承诺'}
        </div>
      </div>

      ${ledger.length ? `<details class="small" style="margin-bottom:10px">
        <summary style="cursor:pointer">AI 调用明细（${ledger.length} 条）</summary>
        <div style="margin-top:6px;max-height:180px;overflow:auto">
          ${ledger.map(e => `<div class="small muted">${esc(e.stageLabel || '')} · ${esc(e.model || '')} · ${e.outChars || 0} 字 · ${esc(e.adoption || 'pending')}</div>`).join('')}
        </div>
      </details>` : ''}

      ${simLog.length ? `<details class="small" style="margin-bottom:10px">
        <summary style="cursor:pointer">片场模拟决策回放（${simLog.length} 条，仅教师可见）</summary>
        <div style="margin-top:6px;max-height:220px;overflow:auto;line-height:1.7">
          ${simLog.map(e => e.action === 'sim_done'
            ? `<div style="padding:4px 0;border-top:1px solid var(--line,#eee)"><b>完成关卡</b> ${esc(e.lesson)} · ${e.pct}% · 程序性 ${e.dims ? e.dims.proc : '-'} / 规则性 ${e.dims ? e.dims.rule : '-'} / 表达性 ${e.dims ? e.dims.expr : '-'}</div>`
            : `<div style="padding:4px 0;border-top:1px solid var(--line,#eee)">
                <span class="muted">${new Date(e.at).toLocaleString('zh-CN')}</span> · ${esc(e.lesson)} 决策 ${Number(e.step) + 1} · ${esc(e.quality || '')}
                ${e.stage ? ` · 机位类型 ${esc(e.stage.kind || '-')} · 轴线 ${esc(e.stage.axis || '-')}` : ''}
                ${e.stage && e.stage.intent ? `<div class="muted" style="margin-left:12px">意图：${esc(e.stage.intent)}</div>` : ''}
              </div>`).join('')}
        </div>
      </details>` : ''}

      <div class="field"><label class="field-label">学生提交内容（${s.words} 字）</label>
        <textarea class="textarea" rows="10" readonly>${esc(s.content)}</textarea></div>

      ${s.quizScore !== null && s.quizScore !== undefined ? `<div class="small" style="margin-bottom:8px">客观题得分：<b>${s.quizScore}</b> 分</div>` : ''}

      <div class="row" style="gap:12px;flex-wrap:wrap">
        <div class="field" style="width:110px"><label class="field-label">评分</label>
          <input class="input" id="gScore" type="number" min="0" max="100" value="${s.grade && s.grade.score !== null ? s.grade.score : ''}"></div>
        <div class="field" style="flex:1;min-width:200px"><label class="field-label">评语（学生能看到）</label>
          <input class="input" id="gComment" maxlength="200" value="${esc(s.grade ? s.grade.comment || '' : '')}"></div>
      </div>
      <div class="row" style="gap:8px">
        <button class="btn btn-primary" id="gSave">保存批改</button>
        <button class="btn" id="gReturn">退回重做</button>
      </div>
    </div></div>`;

  $('#gClose', box).onclick = () => { box.innerHTML = ''; };
  $('#gSave', box).onclick = async () => {
    await grade(subId, { score: Number($('#gScore', box).value) || 0, comment: $('#gComment', box).value, returned: false });
    toast('批改已保存', 'ok');
    box.innerHTML = '';
    teacherView(root);
  };
  $('#gReturn', box).onclick = async () => {
    await grade(subId, { comment: $('#gComment', box).value, returned: true });
    toast('已退回，学生会看到评语', 'ok');
    box.innerHTML = '';
    teacherView(root);
  };
}

/* ───────────────────────── 学生端 ───────────────────────── */

async function studentView(root) {
  const courses = await listCourses();
  const cid = courses[0] ? courses[0].id : '';
  const tasks = cid ? await listTasks(cid) : [];

  enterPage('教学中心', '');

  if (!tasks.length) {
    // 没有任务也要让学习入口可用——不然新用户第一次进来只有一句空话，像块白板
    root.innerHTML = `
      ${await placementCard()}
      ${await growthPanel()}
      ${resourcePanel()}
      <section class="card">
        <div class="card-h"><div class="card-t">阶段任务</div><span class="small muted">等老师发布</span></div>
        <div class="card-b">
          <div class="small muted" style="line-height:1.9">
            老师还没发布任务。上面的<b>能力测评</b>和<b>课程资源（学后快测）</b>现在就能用——
            先测出起点、学两条资源，等任务发布后再回来把它用进作品里。
          </div>
        </div>
      </section>
      <div id="doBox"></div>`;
    bindQuiz(root);
    bindGrowth(root);
    return;
  }

  const byStage = {};
  for (const t of tasks) (byStage[t.stageId] = byStage[t.stageId] || []).push(t);

  root.innerHTML = `
    ${await placementCard()}
    ${await growthPanel()}
    ${resourcePanel()}
    <section class="card">
      <div class="card-h"><div class="card-t">${esc(courses[0].title)}</div>
        <span class="small muted">${esc(courses[0].major)}</span></div>
      <div class="card-b">
        ${STAGES.map(st => {
          const list = byStage[st.id] || [];
          if (!list.length) return '';
          return `<div style="margin-bottom:16px">
            <div class="row-between" style="margin-bottom:6px">
              <b>${st.id} · ${esc(st.name)}</b>
              <span class="small muted">${esc(st.goal)}</span>
            </div>
            <div class="small muted" style="margin-bottom:6px">达标：${esc(st.pass)}</div>
            ${list.map(t => taskRow(t)).join('')}
          </div>`;
        }).join('')}
      </div>
    </section>
    <div id="doBox"></div>`;

  $$('[data-do]', root).forEach(b => {
    b.onclick = () => openTask(b.dataset.do, root);
  });

  bindGrowth(root);

  // 资源学习：学后快测通过才记「已学」（检索练习，低利害可重试）
  bindQuiz(root);
  $$('[data-rstage]', root).forEach(b => {
    b.onclick = () => {
      const st = b.dataset.rstage;
      $$('[data-rstage]', root).forEach(x => x.classList.toggle('on', x === b));
      const box = $('#resList', root);
      if (box) {
        box.innerHTML = resRows(resourcesOf(st === '全部' ? '' : st));
        bindQuiz(box);
      }
    };
  });

  // 体系切换：切完重渲染学生端（测评题与推荐跟体系走）
  $$('[data-track]', root).forEach(b => {
    b.onclick = async () => {
      setTrack(b.dataset.track);
      log('placement_track', { track: b.dataset.track });
      toast(`已切换到「${TRACKS.find(x => x.id === b.dataset.track).name}」体系`, 'ok');
      await studentView(root);
    };
  });
}

/**
 * 能力定位卡：显示当前体系、上次测评摘要，通往测评页。
 * 没测过时引导先测——「按能力定起点，不人人看同一套任务」。
 */
async function placementCard() {
  const trackId = currentTrack();
  const t = TRACKS.find(x => x.id === trackId) || TRACKS[0];
  const hist = loadHistory();
  const last = hist[0];
  const summary = last
    ? last.dims.slice(0, 3).map(d => `${esc(DIMS[d.dim].name)} <b>${esc(d.gradeName.split(' ')[0])}</b>`).join(' · ')
    : '还没测过';
  return `<section class="card">
    <div class="card-h"><div class="card-t">学习体系与能力定位</div>
      <span class="small muted">体系随时可换，测评题跟着变</span></div>
    <div class="card-b">
      <div class="row-between" style="gap:8px;flex-wrap:wrap;margin-bottom:10px">
        <span class="row" style="gap:8px;flex-wrap:wrap">
          ${TRACKS.map(x => `<button class="btn btn-sm ${x.id === trackId ? 'btn-primary' : ''}" data-track="${x.id}">${x.name}</button>`).join('')}
        </span>
        <a href="#/placement" class="btn btn-sm">${last ? '再测一次（复测看提升）' : '第一次用？先测一次'}</a>
      </div>
      <div class="small muted" style="line-height:1.7">
        当前：<b>${esc(t.name)}</b>（${esc(t.major)}） · 上次测评：${summary}
      </div>
    </div>
  </section>`;
}

/**
 * 我的成长面板：展示事实，不展示检测结论。
 *
 * 学生该看到：我调了几次 AI、贡献比例多少、我的写作曲线、阶段进度
 * 学生不该看到：存疑标记、可疑判定、班级排名、他人数据
 */
async function growthPanel() {
  let g;
  try { g = await myGrowth(''); } catch { return ''; }
  let radar = null;
  try { radar = await abilityRadar(''); } catch { /* 雷达只是展示，失败不挡面板 */ }

  const spanTxt = g.spanMs >= 3600e3 ? `${Math.round(g.spanMs / 3600e3)} 小时`
    : g.spanMs >= 60e3 ? `${Math.round(g.spanMs / 60e3)} 分钟` : `${Math.round(g.spanMs / 1000)} 秒`;

  // 阶段达标情况
  const stageRows = STAGE_ORDER.map(sid => {
    const gate = STAGE_GATE[sid];
    const r = checkStage(sid, { aiPct: g.aiPct, done: [] });
    const aiItem = r.items.find(i => i.label.startsWith('AI 直接写入'));
    return `<div class="row-between" style="padding:6px 0;border-bottom:1px solid var(--line,#eee)">
      <span><b>${sid}</b> ${esc(gate.name)}</span>
      <span class="small muted">AI ≤${gate.maxAiPct}% · ${aiItem && aiItem.ok ? '<span style="color:var(--ok,#3a7)">当前达标</span>' : '<span style="color:var(--warn,#c80)">当前超出</span>'}</span>
    </div>`;
  }).join('');

  // 写作曲线
  const maxChars = Math.max(1, ...g.curve.map(c => c.chars || 0));
  const bars = g.curve.slice(-40).map(c => {
    const h = Math.max(3, Math.round((c.chars || 0) / maxChars * 32));
    return `<span title="${c.chars} 字（${c.delta >= 0 ? '+' : ''}${c.delta}）"
      style="display:inline-block;width:6px;height:${h}px;margin-right:2px;vertical-align:bottom;border-radius:2px;background:var(--accent,#5a7)"></span>`;
  }).join('');

  return `<section class="card">
    <div class="card-h"><div class="card-t">我的成长</div>
      <span class="small muted">你自己的数据，随时可导出</span></div>
    <div class="card-b">
      <div style="display:flex;gap:12px;flex-wrap:wrap;margin-bottom:12px">
        <div style="flex:1;min-width:120px;padding:10px 12px;background:var(--accent-soft,#faeee9);border-radius:8px">
          <div class="small muted">我自己写的</div>
          <div style="font-size:22px;font-weight:600;color:var(--accent-deep,#8b2f1d)">${g.humanPct}%</div>
          <div class="small muted">${g.humanChars} 字</div>
        </div>
        <div style="flex:1;min-width:120px;padding:10px 12px;background:var(--bg-soft,#f7f8fa);border-radius:8px">
          <div class="small muted">AI 直接写进来</div>
          <div style="font-size:22px;font-weight:600">${g.aiPct}%</div>
          <div class="small muted">${g.aiDirectChars} 字</div>
        </div>
        <div style="flex:1;min-width:120px;padding:10px 12px;background:var(--bg-soft,#f7f8fa);border-radius:8px">
          <div class="small muted">AI 调用</div>
          <div style="font-size:22px;font-weight:600">${g.aiCalls}</div>
          <div class="small muted">次</div>
        </div>
      </div>

      ${bars ? `<div style="margin-bottom:6px">${bars}</div>
        <div class="small muted" style="margin-bottom:12px">每根竖条 = 一次保存时已写的字数 · 共 ${g.snapshots} 次保存、${g.sessions} 个写作轮次、跨 ${spanTxt}</div>`
        : '<div class="small muted" style="margin-bottom:12px">还没有写作记录。去写点东西，这里会自动记录。</div>'}

      ${radar ? `<div style="margin-bottom:12px">
        <div class="small" style="margin-bottom:6px"><b>六维能力</b>
          <span class="muted"> · 只由你自己做的事算出来——AI 写的字不涨分，你改一个字也涨</span></div>
        ${radar.dims.map(d => `
          <div class="row-between" style="align-items:center;padding:5px 0;gap:10px">
            <span style="min-width:64px"><b>${d.name}</b></span>
            <span style="flex:1;height:8px;background:var(--bg-soft,#f0f0f0);border-radius:4px;overflow:hidden">
              <span style="display:block;height:100%;width:${d.score}%;background:var(--accent,#5a7);border-radius:4px"></span>
            </span>
            <span class="small muted" style="min-width:150px;text-align:right">${d.note}</span>
          </div>`).join('')}
        ${radar.weakest && radar.weakest.score < 50 ? `
          <div class="small" style="margin-top:8px;padding:8px 10px;background:var(--accent-soft,#faeee9);
                      border-radius:8px;line-height:1.7">目前最薄的一维是<b>${radar.weakest.name}</b>（${radar.weakest.note}）——
            去对应的页面练一练，这里会自己涨。</div>` : ''}
      </div>` : ''}

      <div class="small" style="margin-bottom:4px"><b>阶段标准</b>（AI 占比越往后越低——这是成长的标志）</div>
      ${stageRows}

      <div class="row" style="gap:8px;margin-top:12px;flex-wrap:wrap">
        <button class="btn btn-sm" id="btnGrowthReport">导出成长报告</button>
        <span class="small muted">参赛、求职、专升本都能用——证明这是你自己做的</span>
      </div>
      <div id="growthOut" style="margin-top:8px"></div>
    </div>
  </section>`;
}

/** 资源面板：先学资源 → 学后快测通过才算已学（检索练习，低利害可重试） */
function resourcePanel() {
  const counts = resourceCounts();
  const passed = quizPassedIds();
  const rec = recommendedNext(3);
  const recIds = rec.map(r => r.id);
  return `<section class="card">
    <div class="card-h"><div class="card-t">课程资源</div>
      <span class="small muted">快测通过 ${passed.length} / ${RESOURCES.length} 条</span></div>
    <div class="card-b">
      <div class="small" style="margin-bottom:8px;padding:8px 10px;background:var(--bg-soft,#f7f8fa);border-radius:8px;line-height:1.8">
        <b>怎么用</b>：点开资源学习 → 回来点「学后快测」→ 答对才算通过（可重试，答错会讲为什么）。
        ${rec.length ? `接下来建议先学：<b>${rec.map(r => esc(r.title)).join('、')}</b>` : '全部通过——去阶段任务里把它用出来。'}
      </div>
      <div class="tabs" id="resTabs" style="margin-bottom:10px">
        ${['全部', ...STAGES.map(s => s.id)].map(st =>
          `<button class="tab ${st === '全部' ? 'on' : ''}" data-rstage="${st}">${st} <span class="badge" style="margin-left:4px">${counts[st] || 0}</span></button>`
        ).join('')}
      </div>
      <div id="resList">${resRows(RESOURCES, recIds)}</div>
    </div>
  </section>`;
}

function resRows(list, recIds = []) {
  const passed = quizPassedIds();
  if (!list.length) return '<div class="small muted">这个阶段还没有资源</div>';
  return list.map(r => {
    const ok = passed.includes(r.id);
    const quiz = quizOf(r.id);
    return `<div style="padding:8px 0;border-bottom:1px solid var(--line,#eee)">
      <div class="row-between" style="gap:8px;flex-wrap:wrap">
        <div style="flex:1;min-width:220px">
          <a href="${esc(r.url)}" target="_blank" rel="noopener noreferrer" class="small"><b>${esc(r.title)}</b></a>
          ${recIds.includes(r.id) ? '<span class="small" style="padding:1px 7px;border-radius:6px;background:var(--accent-soft,#faeee9);color:var(--accent,#c2571f)">建议先学</span>' : ''}
          <span class="small muted"> · ${esc(KIND_LABEL[r.kind] || r.kind)}${r.duration ? ' · ' + esc(r.duration) : ''}</span>
          <div class="small muted">${esc(r.org)} · 对应能力：${esc(r.ability)}</div>
        </div>
        ${quiz ? `<button class="btn btn-sm ${ok ? 'btn-ghost' : 'btn-primary'}" data-quiz="${r.id}">${ok ? '✓ 已过快测' : '学后快测'}</button>` : ''}
      </div>
      <div class="small muted" style="margin-top:4px">${esc(r.why)}</div>
      <div class="quizBox" data-quizbox="${r.id}" style="display:none;margin-top:8px"></div>
    </div>`;
  }).join('');
}

/** 学后快测交互：展开题目 → 选 → 即时反馈（对=通过并讲为什么对；错=讲为什么错，可重试） */
function bindQuiz(root) {
  $$('[data-quiz]', root).forEach(btn => {
    btn.onclick = () => {
      const id = btn.dataset.quiz;
      const quiz = quizOf(id);
      const res = RESOURCES.find(r => r.id === id);
      const box = $(`[data-quizbox="${id}"]`, root);
      if (!quiz || !box) return;
      if (box.style.display !== 'none') { box.style.display = 'none'; return; }
      box.style.display = 'block';
      paintQuiz(box, id, quiz, res, root);
    };
  });
}

function paintQuiz(box, id, quiz, res, root) {
  const passed = quizPassedIds();
  const already = passed.includes(id);
  box.innerHTML = `
    <div style="padding:10px 12px;border:1px solid var(--line,#e5e5e5);border-radius:10px;background:var(--bg,#fff);line-height:1.8">
      <div class="small" style="font-weight:600;margin-bottom:6px">快测 · ${esc(res ? res.title : '')}${already ? '（已通过，可再练）' : ''}</div>
      <div class="small" style="margin-bottom:8px">${esc(quiz.q)}</div>
      <div style="display:flex;flex-direction:column;gap:6px" id="quizOpts_${id}">
        ${quiz.options.map((o, oi) => `
          <button class="btn btn-sm" data-qopt="${oi}" style="text-align:left;padding:8px 12px;line-height:1.6">${esc(o)}</button>`).join('')}
      </div>
      <div id="quizFb_${id}" style="display:none;margin-top:8px"></div>
    </div>`;
  $$(`#quizOpts_${id} [data-qopt]`, box).forEach(b => {
    b.onclick = () => {
      const pick = Number(b.dataset.qopt);
      const ok = pick === quiz.answer;
      const fb = $(`#quizFb_${id}`, box);
      const color = ok ? 'var(--ok,#3a7)' : 'var(--warn,#c80)';
      fb.style.display = 'block';
      fb.innerHTML = `
        <div style="padding:8px 10px;border-left:4px solid ${color};background:var(--bg-soft,#f7f8fa);border-radius:0 8px 8px 0;line-height:1.8">
          <b style="color:${color}">${ok ? '✓ 通过——这条资源的学习目的你拿到了' : '△ 再想想'}</b><br>
          <span class="small">${esc(quiz.explain)}</span>
          ${ok ? '' : '<div class="small muted" style="margin-top:4px">建议带着这个问题回到资源再看一遍，然后重新选。</div>'}
        </div>`;
      if (ok) {
        const first = !passed.includes(id);
        if (first) {
          markQuizPassed(id);
          markSeen(id);
          log('study_quiz', { resId: id, tries: 1, student: studentNameSafe() });
        }
        // 刷新按钮状态与计数
        btn.textContent = '✓ 已过快测';
        btn.className = 'btn btn-sm btn-ghost';
        const head = $('.card-h .small.muted', box.closest('section'));
        if (head) head.textContent = `快测通过 ${quizPassedIds().length} / ${RESOURCES.length} 条`;
        // 关掉其它选项
        $$(`#quizOpts_${id} [data-qopt]`, box).forEach(x => { x.disabled = true; });
      } else {
        // 错误选项置灰，允许换一个再选
        b.disabled = true;
        b.style.opacity = 0.5;
      }
    };
  });
}

function studentNameSafe() {
  try { return localStorage.getItem('edu:lastName') || '本机学生'; } catch { return '本机学生'; }
}

/** 导出成长报告（有任务/无任务两种空状态共用） */
function bindGrowth(root) {
  const btnRep = $('#btnGrowthReport', root);
  if (!btnRep) return;
  btnRep.onclick = async () => {
    try {
      const md = await growthReport({ scriptTitle: '我的作品', student: '我' });
      const out = $('#growthOut', root);
      if (out) {
        out.innerHTML = `<textarea class="textarea" rows="8" readonly style="font-size:12.5px">${esc(md)}</textarea>
          <div class="small muted" style="margin-top:4px">已生成，可全选复制保存</div>`;
      }
      toast('成长报告已生成', 'ok');
    } catch (e) {
      toast('生成失败：' + (e.message || '未知错误'), 'warn');
    }
  };
}

function taskRow(t) {
  return `<div class="row-between" style="padding:8px 0;border-bottom:1px solid var(--line,#eee);gap:8px;flex-wrap:wrap">
    <div>
      <b>${esc(t.title)}</b>
      <span class="small muted"> · ${esc(t.kind)}${t.minWords ? ' · 最少 ' + t.minWords + ' 字' : ''}${t.due ? ' · 截止 ' + esc(t.due) : ''}</span>
      <div class="small muted">${esc(t.req || '')}</div>
    </div>
    <button class="btn btn-sm btn-primary" data-do="${t.id}">去做</button>
  </div>`;
}

/** 学生做任务：按 kind 给不同界面 */
async function openTask(taskId, root) {
  const t = await getTask(taskId);
  if (!t) { toast('任务不存在', 'warn'); return; }
  const box = $('#doBox', root);
  if (!box) return;

  const quiz = Array.isArray(t.quiz) ? t.quiz : [];

  box.innerHTML = `
    <section class="card"><div class="card-b">
      <div class="row-between" style="margin-bottom:8px">
        <b>${esc(t.title)}</b>
        <button class="btn btn-sm btn-ghost" id="dBack">返回</button>
      </div>
      <div class="small muted" style="margin-bottom:10px">${esc(t.req || '')}${t.theme ? ' · 建议用「' + esc(t.theme) + '」板块素材' : ''}</div>

      <div class="field"><label class="field-label">你的名字</label>
        <input class="input" id="dName" maxlength="20" placeholder="提交文件会用到"></div>

      ${t.kind === '做题' && quiz.length ? `
        <div class="field"><label class="field-label">客观题（${quiz.length} 题）</label>
          ${quiz.map((q, i) => `<div style="margin-bottom:10px">
            <div class="small"><b>${i + 1}. ${esc(q.q || '')}</b></div>
            ${(q.options || []).map((o, j) => `
              <label class="small" style="display:block;margin-left:14px">
                <input type="radio" name="q${i}" value="${j}"> ${esc(o)}
              </label>`).join('')}
          </div>`).join('')}
        </div>` : ''}

      <div class="field"><label class="field-label">${t.kind === '做题' ? '补充说明（可选）' : '你的作品'}</label>
        <textarea class="textarea" id="dContent" rows="12" placeholder="${t.kind === '分镜' ? '按镜头写：景别 / 机位 / 运动 / 画面 / 台词' : t.kind === '表演' ? '写台词与动作提示' : t.kind === '编导' ? '写导演构思：主题、人物、调度设想' : '在这里写你的剧本……'}"></textarea></div>

      <div id="dGate" style="margin:10px 0"></div>

      ${t.needDeclare ? `<div class="field"><label class="small"><input type="checkbox" id="dDeclare">
        <b>AI 使用声明</b>：AI 只用于辅助（查资料/给建议/检查），正文与核心创意由我本人完成。</label></div>` : ''}
      ${t.needPledge ? `<div class="field"><label class="small"><input type="checkbox" id="dPledge">
        <b>原创承诺</b>：这份作业是我本人完成，不是从别处直接搬来，也不是把 AI 生成内容当自己的交。</label></div>` : ''}

      <button class="btn btn-primary" id="dSubmit">提交</button>
    </div></section>`;

  $('#dBack', box).onclick = () => { box.innerHTML = ''; };

  const content = $('#dContent', box);
  const gate = $('#dGate', box);
  const words = () => content.value.replace(/\s/g, '').length;

  const refresh = () => {
    const w = words();
    const need = t.minWords || 0;
    const ok = (b) => b ? '✓' : '✗';
    const c = (b) => b ? 'var(--ok,#3a7)' : 'var(--danger,#c44)';
    const items = [];
    if (t.kind !== '做题') items.push(`<div style="color:${c(w >= need)}">${ok(w >= need)} 字数 ${w}/${need}</div>`);
    if (t.needDeclare) items.push(`<div style="color:${c($('#dDeclare', box).checked)}">${ok($('#dDeclare', box).checked)} AI 使用声明</div>`);
    if (t.needPledge) items.push(`<div style="color:${c($('#dPledge', box).checked)}">${ok($('#dPledge', box).checked)} 原创承诺</div>`);
    gate.innerHTML = `<div class="small" style="border-left:3px solid var(--line,#ddd);padding:6px 10px;background:var(--bg-soft,#f7f8fa);border-radius:6px">
      <b>提交前检查</b>${items.join('')}</div>`;
  };

  content.oninput = refresh;
  ['dDeclare', 'dPledge'].forEach(id => { const el = $('#' + id, box); if (el) el.onchange = refresh; });
  refresh();

  $('#dSubmit', box).onclick = async () => {
    const student = ($('#dName', box).value || '').trim() || '无名';
    const text = content.value;
    const w = words();

    if (t.kind !== '做题' && w < (t.minWords || 0)) {
      toast(`还差 ${t.minWords - w} 字`, 'warn');
      return;
    }
    if (t.needDeclare && !$('#dDeclare', box).checked) { toast('请先勾选 AI 使用声明', 'warn'); return; }
    if (t.needPledge && !$('#dPledge', box).checked) { toast('请先勾选原创承诺', 'warn'); return; }

    // 做题型：自动判分并留痕
    let quizAnswers = {}, quizScore = null;
    if (t.kind === '做题' && quiz.length) {
      quiz.forEach((q, i) => {
        const picked = box.querySelector(`input[name="q${i}"]:checked`);
        quizAnswers[i] = picked ? Number(picked.value) : null;
      });
      const r = gradeQuiz(quiz, quizAnswers);
      quizScore = r.score;
    }

    // 过程证据链与 AI 台账：学生端提交时带上，教师端才看得到
    let evidence = null, aiLedger = [];
    try {
      const T = await import('../process-trace.js');
      const L = await import('../ai-ledger.js');
      const rows = await T.list('');
      evidence = T.evidenceOf(rows, w);
      aiLedger = (await L.list('')).slice(0, 100).map(e => ({
        at: e.at, stageLabel: e.stageLabel, boundary: e.boundary,
        model: e.model, outChars: e.outChars, adoption: e.adoption
      }));
    } catch { /* 证据读不到不影响提交 */ }

    await submit(taskId, {
      student, content: text, words: w,
      evidence, aiLedger,
      declared: t.needDeclare ? true : false,
      pledged: t.needPledge ? true : false,
      quizAnswers, quizScore
    });

    log('submit', { taskId, student, words: w });
    try { localStorage.setItem('edu:lastName', student); } catch { /* 存不了就算了 */ }
    toast(quizScore !== null ? `已提交，客观题 ${quizScore} 分` : '已提交，等老师批改', 'ok');
    box.innerHTML = '';
    studentView(root);
  };
}
