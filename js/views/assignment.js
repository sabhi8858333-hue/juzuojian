/**
 * 作业中心（教学模式）——职教赛道"教改证据机器"的产品化。
 *
 * 教师：创建作业 → 导出作业文件给学生 → 收学生提交文件 → 批改评分 → 导出成绩 CSV。
 * 学生：导入作业文件 → 写剧本 → 导出提交文件（含成长元数据）→ 查看成绩。
 * 全程纯本地文件交换，无服务器无账号——隐私优先，正是参赛材料里"本地优先哲学"的延伸。
 * 另有"成长档案"：累计创作统计，专升本材料的实测数据从这里长出来。
 */
import { esc, $, $$, toast, download, pickFile, wordCount, fmtDate, uid, confirmDialog, openModal } from '../ui.js';
import { chat } from '../ai.js';
import { load as realmLoad, confirmPromote, rejectPromote } from '../realm.js';
import { loadProfileV2, teacherReviewV2 } from '../profile.js';
import { careerStatus, confirmPortfolio } from '../career.js';
import { loadReviews, saveReview } from '../placement.js';

export const TITLE = '作业中心';
export const SUBTITLE = '教师布置 · 学生提交 · 全程离线，数据不出电脑';

const T_KEY = 'studio:hw:teacher';
const S_KEY = 'studio:hw:student';
const ROLE_KEY = 'studio:hw:role';
const G_KEY = 'studio:hw:growth';

function load(key, fallback) {
  try {
    const v = JSON.parse(localStorage.getItem(key) || 'null');
    return v && typeof v === 'object' ? v : fallback;
  } catch { return fallback; }
}
function save(key, val) {
  try { localStorage.setItem(key, JSON.stringify(val)); } catch { /* 存储满就算了 */ }
}
function tdb() { return load(T_KEY, { hws: [], subs: [] }); }
function sdb() { return load(S_KEY, { hws: [], subs: [] }); }
function role() { return localStorage.getItem(ROLE_KEY) === 'student' ? 'student' : 'teacher'; }
function growth() { return load(G_KEY, { works: 0, words: 0, updated: 0 }); }

const STATUS_S = (sub) => sub && sub.grade ? '已批改' : (sub ? '已交，待批改' : '待完成');

/* AI 导演审稿——"让普通人也体验到天赋"：天赋 = 被好导演指导的机会 */
const DIRECTOR_SYS = '你是一位拿过奖的电影导演兼编剧导师，正在给第一次写剧本的年轻人做剧本诊断。你的学生可能毫无天赋基础，但你要在他写得像样的地方真诚地夸，在薄弱的地方直接但不伤人地指出。请输出（用中文，用以下结构）：\n【四维诊断】每维给 1-10 分 + 一句话诊断：\n① 价值转折（这场戏的情绪/处境有没有翻转）\n② 潜台词（台词是说出来的还是藏着的）\n③ 镜头感（文字能不能被拍出来，有没有画面）\n④ 节奏（有没有废话场景，晚进早出了吗）\n【改写示例】挑 1 处最需要改的原句，给出"原句 → 导演版改写"的对比\n【导演的一句话】总评，像一个相信他的导师会说的话。\n诊断要具体到他的原文，不许空泛。总分控制在 500 字内。';

async function directorReview(script, onDone, onFail) {
  const modal = openModal({
    title: '🎬 导演审稿中……',
    body: `<div style="text-align:center;padding:18px 6px"><div class="small muted">导演正在逐行看你的剧本</div>
      <div style="margin:14px auto 0;width:42px;height:42px;border:3px solid var(--line,#ddd);border-top-color:var(--accent,#888);border-radius:50%;animation:spin 0.9s linear infinite"></div>
      <style>@keyframes spin{to{transform:rotate(360deg)}}</style></div>`,
    width: 480
  });
  try {
    const out = await chat({
      system: DIRECTOR_SYS,
      user: '请诊断下面这个学生剧本：\n\n' + script.slice(0, 6000),
      maxTokens: 1500,
      temperature: 0.6
    });
    modal.close?.();
    onDone(out);
  } catch (e) {
    modal.close?.();
    onFail(e);
  }
}

/* ---------------- 教师 ---------------- */

function teacherView(root) {
  const db = tdb();
  root.innerHTML = `
    <div style="max-width:820px">
      <section class="card">
        <div class="card-h"><div class="card-t">新建剧本作业</div><span class="small muted">导出作业文件发给学生（微信/邮件均可）</span></div>
        <div class="card-b">
          <div class="field"><label class="field-label">作业标题</label>
            <input class="input" id="hwTitle" maxlength="60" placeholder="例：三场戏写活一个「口是心非」的父亲" /></div>
          <div class="field"><label class="field-label">创作要求</label>
            <textarea class="textarea" id="hwReq" rows="3" maxlength="300" placeholder="例：必须包含一次价值转折；台词不允许直给；字数 600-900。"></textarea></div>
          <div style="display:flex;gap:12px">
            <div class="field" style="flex:1"><label class="field-label">最少字数</label>
              <input class="input" id="hwMin" type="number" min="0" value="300" /></div>
            <div class="field" style="flex:1"><label class="field-label">截止日期（可选）</label>
              <input class="input" id="hwDue" type="date" /></div>
          </div>
          <div class="field">
            <label class="field-label">过程要求 <span class="field-hint">决定学生提交时必须满足什么，缺一项就交不了</span></label>
            <div style="display:flex;gap:16px;flex-wrap:wrap;margin-top:4px">
              <label class="small"><input type="checkbox" id="hwNeedTrace" checked /> 至少留 3 次过程记录</label>
              <label class="small"><input type="checkbox" id="hwNeedDeclare" checked /> 必须附 AI 使用声明</label>
              <label class="small"><input type="checkbox" id="hwNeedPledge" checked /> 必须勾选原创承诺</label>
            </div>
            <div class="small muted" style="margin-top:6px">
              过程记录由工具自动生成，学生改不了。声明与承诺对应教育部《教师生成式人工智能应用指引（第一版）》：
              「须明确禁止学生直接提交由人工智能生成的作业内容……要求学生在提交作业中声明使用环节与具体方式」。
            </div>
          </div>
          <button class="btn primary" id="hwCreate">创建并导出作业文件</button>
        </div>
      </section>

      <section class="card" id="tGrowth">
        <div class="card-h"><div class="card-t">成长确认（分流培养）</div><span class="small muted">突破须教师确认 · 档位复核人工优先 · 全程留痕</span></div>
        <div class="card-b" id="tGrowthBody"></div>
      </section>

      <section class="card">
        <div class="card-h"><div class="card-t">收到的提交与批改</div>
          <div style="display:flex;gap:8px">
            <button class="btn" id="hwReport">导出全班成长报告</button>
            <button class="btn" id="hwImportSub">导入学生提交文件</button>
          </div></div>
        <div class="card-b" id="tHwList"></div>
      </section>
    </div>`;

  $('#hwCreate', root).onclick = () => {
    const title = ($('#hwTitle', root).value || '').trim();
    const req = ($('#hwReq', root).value || '').trim();
    const minWords = Math.max(0, Number($('#hwMin', root).value) || 0);
    const due = ($('#hwDue', root).value || '').trim();
    if (!title) { toast('作业标题要写', 'warn'); return; }
    const db = tdb();
    const hw = {
      id: uid('hw'), title, req, minWords, due, createdAt: Date.now(),
      // 过程要求：提交闸门的依据。旧作业没有这些字段时按默认从严处理。
      needTrace: $('#hwNeedTrace', root).checked,
      needDeclare: $('#hwNeedDeclare', root).checked,
      needPledge: $('#hwNeedPledge', root).checked
    };
    db.hws.unshift(hw);
    save(T_KEY, db);
    download(`作业-${title}.assignment.json`, JSON.stringify({ kind: 'hw-assignment', hw }, null, 2), 'application/json');
    toast('作业已创建，作业文件已导出——发给学生', 'ok');
    renderList();
  };

  $('#hwImportSub', root).onclick = async () => {
    const files = await pickFile('.json');
    if (!files || !files.length) return;
    const db = tdb();
    let n = 0;
    for (const f of files) {
      try {
        const obj = JSON.parse(f.text);
        if (obj.kind !== 'hw-submission' || !obj.hwId || !obj.student) continue;
        if (!db.hws.some(h => h.id === obj.hwId)) continue;
        db.subs = db.subs.filter(s => !(s.hwId === obj.hwId && s.student === obj.student)); // 同生同作业覆盖旧版
        db.subs.push({
          hwId: obj.hwId, student: obj.student, script: String(obj.script || ''),
          words: Number(obj.words) || wordCount(String(obj.script || '')),
          aiCalls: Number(obj.aiCalls) || 0,
          submittedAt: Number(obj.submittedAt) || Date.now(),
          score: null, comment: '',
          // 过程证据链：学生提交包里带的，教师据此核验。旧提交没有这个字段时留空。
          evidence: obj.evidence || null,
          declared: !!obj.declared,
          pledged: !!obj.pledged
        });
        n++;
      } catch { /* 坏文件跳过 */ }
    }
    save(T_KEY, db);
    toast(n ? `收到 ${n} 份提交` : '没有有效的提交文件', n ? 'ok' : 'warn');
    renderList();
  };

  // v3.4.3 全班成长报告（教育维度交付物）：Markdown 一键出，可直接贴项目书/打印
  $('#hwReport', root).onclick = () => {
    const db = tdb();
    if (!db.subs.length) { toast('还没有收到提交，报告无从生成', 'warn'); return; }
    const byStudent = {};
    for (const s of db.subs) {
      const k = s.student || '无名';
      byStudent[k] = byStudent[k] || { n: 0, words: 0, scores: [], last: 0 };
      byStudent[k].n++;
      byStudent[k].words += s.words || 0;
      if (s.score !== null && s.score !== undefined) byStudent[k].scores.push(s.score);
      byStudent[k].last = Math.max(byStudent[k].last, s.submittedAt || 0);
    }
    const names = Object.keys(byStudent);
    const allScores = db.subs.filter(s => s.score !== null && s.score !== undefined).map(s => s.score);
    const totalWords = db.subs.reduce((a, s) => a + (s.words || 0), 0);
    const lines = [];
    lines.push(`# 剧作间 · 班级创作成长报告`);
    lines.push(`> 导出时间：${fmtDate(Date.now(), true)} · 数据来源：作业中心（本地统计，无服务器）`);
    lines.push('');
    lines.push(`## 班级概览`);
    lines.push(`- 参与学生：**${names.length} 人**`);
    lines.push(`- 作业数量：**${db.hws.length} 个** · 收到提交：**${db.subs.length} 份**`);
    lines.push(`- 累计创作字数：**${totalWords} 字**（人均 ${Math.round(totalWords / names.length)} 字）`);
    if (allScores.length) lines.push(`- 批改评分：${allScores.length} 份 · 班级平均 **${Math.round(allScores.reduce((a, b) => a + b, 0) / allScores.length)} 分** · 最高 ${Math.max(...allScores)} 分`);
    lines.push('');
    lines.push(`## 学生明细`);
    lines.push(``);
    lines.push(`| 学生 | 提交次数 | 累计字数 | 平均分 | 最近提交 |`);
    lines.push(`|---|---|---|---|---|`);
    for (const n of names) {
      const d = byStudent[n];
      const avg = d.scores.length ? Math.round(d.scores.reduce((a, b) => a + b, 0) / d.scores.length) + ' 分' : '待批改';
      lines.push(`| ${n} | ${d.n} | ${d.words} | ${avg} | ${fmtDate(d.last, true)} |`);
    }
    lines.push('');
    lines.push(`## 作业维度`);
    lines.push(``);
    lines.push(`| 作业 | 要求 | 收到 | 已批 |`);
    lines.push(`|---|---|---|---|`);
    for (const hw of db.hws) {
      const subs = db.subs.filter(s => s.hwId === hw.id);
      const graded = subs.filter(s => s.score !== null && s.score !== undefined).length;
      lines.push(`| ${hw.title} | 最少 ${hw.minWords} 字 | ${subs.length} | ${graded} |`);
    }
    lines.push('');
    // 成长台（本机）：数据存学生浏览器，班级汇总需收集学生导出的成长报告/合规材料包
    try {
      const recs = JSON.parse(localStorage.getItem('growth-desk-v1') || '[]');
      if (Array.isArray(recs) && recs.length) {
        const days = new Set(recs.map(r => r.date)).size;
        const aiUsed = recs.filter(r => r.aiQ).length;
        lines.push(`## 成长台（本机数据）`);
        lines.push('');
        lines.push(`- 成长记录：**${recs.length} 条** · 学习天数：**${days} 天** · 使用过 AI 追问：**${aiUsed} 次**`);
        lines.push('- 说明：成长台数据存于学生本机浏览器；班级汇总请收集学生导出的《成长报告》或《合规材料包》。');
        lines.push('');
      }
    } catch { /* 读不到就跳过，不影响报告主体 */ }
    lines.push(`*本报告由剧作间作业中心自动生成——教学证据链的一部分：教师布置 → 学生创作 → 数据沉淀，全程离线。*`);
    download(`班级创作成长报告-${fmtDate(Date.now())}.md`, lines.join('\n'), 'text/markdown;charset=utf-8');
    toast('全班成长报告已导出（Markdown）', 'ok');
  };

  function renderList() {
    const db = tdb();
    const box = $('#tHwList', root);
    if (!db.hws.length) { box.innerHTML = `<div class="small muted">还没有作业。创建一个，导出文件发给学生。</div>`; return; }    box.innerHTML = db.hws.map(hw => {
      const subs = db.subs.filter(s => s.hwId === hw.id);
      const graded = subs.filter(s => s.score !== null && s.score !== undefined).length;
      return `<div style="border:1px solid var(--line,#ddd);border-radius:10px;padding:10px 12px;margin-bottom:10px">
        <div class="row-between"><b>${esc(hw.title)}</b><span class="small muted">收到 ${subs.length} 份 · 已批 ${graded}</span></div>
        <div class="small muted" style="margin:4px 0">${esc(hw.req || '无特殊要求')} · 最少 ${hw.minWords} 字${hw.due ? ' · 截止 ' + esc(hw.due) : ''}</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button class="btn" data-act="resend" data-id="${hw.id}">重新导出作业文件</button>
          <button class="btn" data-act="grade" data-id="${hw.id}">批改</button>
          <button class="btn" data-act="csv" data-id="${hw.id}" ${subs.length ? '' : 'disabled'}>导出成绩 CSV</button>
          <button class="btn danger" data-act="del" data-id="${hw.id}">删除</button>
        </div>
        ${subs.length ? `<div class="small" style="margin-top:8px">${subs.map(s => `${esc(s.student)} · ${s.words} 字 · ${STATUS_S(s)}${s.score !== null && s.score !== undefined ? ' · ' + s.score + ' 分' : ''}${traceBadge(s)}`).join('；')}</div>` : ''}
      </div>`;
    }).join('');
    $$('button[data-act]', box).forEach(b => { b.onclick = () => act(b.dataset.act, b.dataset.id); });
  }

  /** 列表里的过程核验小标：ok 不标，attention/doubt 用文字说明，交给老师判断 */
  function traceBadge(s) {
    const lv = s.evidence && s.evidence.level;
    if (!lv) return ' · <span class="muted">无过程记录</span>';
    if (lv === 'ok') return ' · <span style="color:var(--ok,#3a7)">过程连续</span>';
    if (lv === 'attention') return ' · <span style="color:var(--warn,#c80)">过程待核实</span>';
    return ' · <span style="color:var(--danger,#c44)">过程存疑</span>';
  }

  /**
   * 批改页的过程核验面板。
   * 纪律：只呈现事实与提示，不下「作弊」结论——标记只表示「值得问一句」。
   */
  function evidencePanel(s) {
    const ev = s.evidence;
    if (!ev) {
      return `<div class="small" style="border-left:3px solid var(--warn,#c80);background:var(--warn-bg,#fff8e6);padding:8px 10px;border-radius:6px;margin-bottom:12px">
        <b>这份提交没有过程记录。</b>可能是旧版工具交的，也可能是写完后直接粘贴进来的。
        <div class="muted" style="margin-top:4px">建议：让学生用工具重新写一遍再交，或当面问创作过程。</div>
      </div>`;
    }
    const color = ev.level === 'ok' ? 'var(--ok,#3a7)' : (ev.level === 'attention' ? 'var(--warn,#c80)' : 'var(--danger,#c44)');
    const bg = ev.level === 'ok' ? 'var(--ok-bg,#eefaf3)' : (ev.level === 'attention' ? 'var(--warn-bg,#fff8e6)' : 'var(--danger-bg,#fdeeee)');
    const st = ev.stats || {};
    const trace = Array.isArray(ev.trace) ? ev.trace : [];
    // 写作曲线：用小竖条表现每次保存时的字数高低，一眼看出是「一步步写」还是「一次塞进来」
    const maxChars = Math.max(1, ...trace.map(t => t.chars || 0));
    const bars = trace.map(t => {
      const h = Math.max(2, Math.round((t.chars || 0) / maxChars * 28));
      const jump = (t.delta || 0) > 0 && (t.chars || 0) > 0 && (t.delta / Math.max(1, t.chars)) > 0.6;
      return `<span title="${fmtDate(t.at, true)} · ${t.chars} 字（${t.delta >= 0 ? '+' : ''}${t.delta}）"
        style="display:inline-block;width:6px;height:${h}px;margin-right:2px;vertical-align:bottom;border-radius:2px;
               background:${jump ? 'var(--danger,#c44)' : 'var(--accent,#5a7)'}"></span>`;
    }).join('');
    const flags = (ev.flags || []).map(f => `<li>${esc(f.text)}</li>`).join('');
    return `<div style="border-left:3px solid ${color};background:${bg};padding:10px 12px;border-radius:6px;margin-bottom:12px">
      <div class="row-between">
        <b>过程核验：${esc(ev.summary || '')}</b>
        <span class="small muted">${st.snapshots || 0} 次保存 · ${st.sessions || 0} 个写作轮次${st.spanTxt ? ' · 跨 ' + esc(st.spanTxt) : ''}</span>
      </div>
      ${bars ? `<div style="margin:8px 0 4px">${bars}</div>
        <div class="small muted">每根竖条 = 一次保存时已写的字数（红色 = 单次写入占比过高）</div>` : ''}
      ${flags ? `<ul class="small" style="margin:8px 0 0 18px;padding:0">${flags}</ul>` : ''}
      <div class="small muted" style="margin-top:8px">
        AI 使用：${s.aiCalls || 0} 次调用 · ${s.declared ? '已附 AI 使用声明' : '未附 AI 使用声明'} ·
        ${s.pledged ? '已勾原创承诺' : '未勾原创承诺'}
      </div>
      <div class="small muted" style="margin-top:4px">
        提示项不构成对原创性的判定，只表示这里值得问一句。过程记录由工具自动生成，学生不可编辑。
      </div>
    </div>`;
  }

  async function act(a, id) {
    const db = tdb();
    const hw = db.hws.find(h => h.id === id);
    if (!hw) return;
    if (a === 'resend') {
      download(`作业-${hw.title}.assignment.json`, JSON.stringify({ kind: 'hw-assignment', hw }, null, 2), 'application/json');
      return;
    }
    if (a === 'del') {
      if (!(await confirmDialog({ title: '删除作业', message: `删除「${hw.title}」及收到的全部提交？`, danger: true }))) return;
      save(T_KEY, { hws: db.hws.filter(h => h.id !== id), subs: db.subs.filter(s => s.hwId !== id) });
      renderList();
      return;
    }
    const subs = db.subs.filter(s => s.hwId === id);
    if (a === 'csv') {
      const rows = [['学生', '字数', 'AI调用', '提交时间', '评分', '评语']].concat(subs.map(s => [s.student, s.words, s.aiCalls, fmtDate(s.submittedAt, true), s.score ?? '', (s.comment || '').replace(/[\n,]/g, '，')]));
      download(`成绩-${hw.title}.csv`, '\uFEFF' + rows.map(r => r.join(',')).join('\n'), 'text/csv;charset=utf-8');
      return;
    }
    if (a === 'grade') {
      let idx = 0;
      const show = () => {
        const s = subs[idx];
        openGrade(s);
      };
      const openGrade = (s) => {
        root.innerHTML = `
          <div style="max-width:820px">
            <div class="row-between" style="margin-bottom:10px">
              <b>批改：${esc(s.student)} · ${esc(hw.title)}</b>
              <span>${idx + 1}/${subs.length}
                <button class="btn" id="gPrev" ${idx === 0 ? 'disabled' : ''}>上一份</button>
                <button class="btn" id="gNext" ${idx === subs.length - 1 ? 'disabled' : ''}>下一份</button>
                <button class="btn" id="gBack">返回列表</button></span>
            </div>
            <section class="card"><div class="card-b">
              ${evidencePanel(s)}
              <div class="field"><label class="field-label">学生剧本（${s.words} 字 · 提交于 ${fmtDate(s.submittedAt, true)}）</label>
                <textarea class="textarea" id="gScript" rows="14" readonly>${esc(s.script)}</textarea></div>
              <div style="display:flex;gap:12px">
                <div class="field" style="width:120px"><label class="field-label">评分（0-100）</label>
                  <input class="input" id="gScore" type="number" min="0" max="100" value="${s.score ?? ''}" /></div>
                <div class="field" style="flex:1"><label class="field-label">评语</label>
                  <input class="input" id="gComment" maxlength="200" value="${esc(s.comment || '')}" placeholder="一句话点评，学生会看到" /></div>
              </div>
              <button class="btn primary" id="gSave">保存本次批改${idx < subs.length - 1 ? '并下一份' : ''}</button>
              <button class="btn" id="gReview" style="margin-left:8px">🎬 问导演意见</button>
              <div id="gReviewOut" style="display:none;margin-top:10px"></div>
            </div></section>
          </div>`;
        $('#gPrev', root).onclick = () => { idx--; show(); };
        $('#gNext', root).onclick = () => { idx++; show(); };
        $('#gBack', root).onclick = () => { root.innerHTML = ''; teacherView(root); };
        $('#gSave', root).onclick = () => {
          const score = Number($('#gScore', root).value);
          const d2 = tdb();
          const t = d2.subs.find(x => x.hwId === s.hwId && x.student === s.student);
          if (t) { t.score = Number.isFinite(score) ? score : null; t.comment = ($('#gComment', root).value || '').trim(); save(T_KEY, d2); }
          toast('已保存', 'ok');
          if (idx < subs.length - 1) { idx++; show(); } else { root.innerHTML = ''; teacherView(root); }
        };
        $('#gReview', root).onclick = () => {
          const out = $('#gReviewOut', root);
          out.style.display = 'block';
          out.innerHTML = `<div class="small muted">导演正在看……</div>`;
          directorReview(s.script,
            (text) => {
              out.innerHTML = `<section class="card"><div class="card-b"><div style="white-space:pre-wrap;line-height:1.75">${esc(text)}</div></div></section>`;
            },
            (e) => {
              out.style.display = 'none';
              toast('导演暂时不在（' + (e?.message || 'AI 未配置或网络问题') + '）', 'warn');
            });
        };
      };
      if (!subs.length) { toast('这份作业还没收到提交', 'warn'); return; }
      show();
    }
  }

  /**
   * 成长确认面板（2026-12-22 v2）：突破确认 + 分流档案档位复核。
   * 纪律：AI 不参与判定——突破由教师确认（realm.confirmPromote）；
   * 档位复核按 TC260 教育 6.5「重大影响评价须人工审核批准/否决/调整并说明」执行，调整须留理由。
   */
  function renderGrowth() {
    const box = $('#tGrowthBody', root);
    if (!box) return;
    const s = realmLoad();
    const p = loadProfileV2();
    const rows = [];
    if (s.pending) {
      rows.push(`<div style="border:1px solid var(--line,#ddd);border-radius:10px;padding:10px 12px;margin-bottom:10px">
        <b>待确认：境界突破申请</b>
        <div class="small muted" style="margin:4px 0">${esc(s.pending.from)} → ${esc(s.pending.to)} · 申请于 ${fmtDate(s.pending.at, true)}</div>
        <div class="small" style="margin:4px 0">学生说明：${esc(s.pending.note || '（未填）')}</div>
        <div style="display:flex;gap:8px;margin-top:6px">
          <button class="btn primary" id="tOk">确认突破</button>
          <button class="btn" id="tNo">驳回</button>
        </div>
        <div class="small muted" style="margin-top:6px">确认后境界 +1、经验清零；驳回只清申请，不动境界与经验。AI 不参与判定。</div>
      </div>`);
    } else {
      rows.push(`<div class="small muted" style="margin-bottom:10px">当前没有待确认的突破申请（学生满 3 星提交申请后会出现在这里）。</div>`);
    }
    if (p) {
      rows.push(`<div style="border:1px solid var(--line,#ddd);border-radius:10px;padding:10px 12px">
        <b>分流档案复核</b>
        <div class="small" style="margin:4px 0;line-height:1.9">
          ${esc(p.trackName || p.track)} · ${esc(p.abilityName || p.ability)} · 档位 <b>${esc(p.tierName || p.tier || '')}</b>${p.talentV2 ? ' · 天赋 ' + esc(p.talentV2.nameV2 || '') : ''}
          ${p.teacherReview ? `<div class="small muted">上次复核：${esc(p.teacherReview.tierName || '')}${p.teacherReview.note ? '（' + esc(p.teacherReview.note) + '）' : ''} · ${fmtDate(p.teacherReview.at, true)}</div>` : ''}
        </div>
        <div class="small muted" style="margin:6px 0">档位只描述起步位置，不是能力评级；教师可按实际观察调整，调整须说明理由并写入档案。</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
          <select class="input" id="tTier" style="width:auto">
            <option value="open" ${p.tier === 'open' ? 'selected' : ''}>开门</option>
            <option value="choose" ${p.tier === 'choose' ? 'selected' : ''}>择路</option>
            <option value="foundation" ${p.tier === 'foundation' ? 'selected' : ''}>筑基</option>
            <option value="observe" ${p.tier === 'observe' ? 'selected' : ''}>未定·观察</option>
          </select>
          <input class="input" id="tNote" maxlength="120" placeholder="复核理由（会写入学生档案）" style="flex:1;min-width:180px" />
          <button class="btn" id="tReview">保存复核</button>
        </div>
      </div>`);
    } else {
      rows.push(`<div class="small muted">还没有 v2 分流档案（学生完成分流入门后出现在这里）。</div>`);
    }

    // 转职作品确认（融合 P1）：教师见到作品后才登记——出口证据不由 AI 判定
    const cs = careerStatus();
    const cands = cs.filter(c => c.unlocked || c.evidence.portfolio.ok);
    if (cands.length) {
      rows.push(`<div style="border:1px solid var(--line,#ddd);border-radius:10px;padding:10px 12px;margin-top:10px">
        <b>转职作品确认</b>
        <div class="small muted" style="margin:4px 0">学生已达标的职业在此登记作品（1 份完整片/剧本/表演片段）。不登记不影响已就职，只影响「可申请」建议。</div>
        ${cands.map(c => `<div class="small" style="display:flex;gap:8px;align-items:center;margin-top:6px">
          <span style="min-width:96px"><b>${esc(c.name)}</b></span>
          <span class="muted" style="flex:1">${c.evidence.portfolio.ok ? '已确认 ' + fmtDate(c.evidence.portfolio.at, true) + (c.evidence.portfolio.note ? '（' + esc(c.evidence.portfolio.note) + '）' : '') : '待登记'}</span>
          ${c.evidence.portfolio.ok ? '' : `<button class="btn btn-sm" data-pf="${esc(c.id)}">登记作品</button>`}
        </div>`).join('')}
      </div>`);
    }

    // 测评异议复核（融合 P2）：人工复核留痕，以人工结论为准
    const rev = loadReviews()[0] || null;
    rows.push(`<div style="border:1px solid var(--line,#ddd);border-radius:10px;padding:10px 12px;margin-top:10px">
      <b>测评异议复核</b>
      <div class="small muted" style="margin:4px 0">学生对测评结果有异议时，由教师人工复核并留痕；以人工复核结论为准。</div>
      ${rev ? `<div class="small muted">上次复核：${esc(rev.verdict)}${rev.note ? '（' + esc(rev.note) + '）' : ''} · ${fmtDate(rev.at, true)}</div>` : ''}
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:6px">
        <select class="input" id="tVerdict" style="width:auto">
          <option value="维持原判">维持原判</option>
          <option value="以人工复核为准·安排复测">以人工复核为准·安排复测</option>
          <option value="以人工复核为准·补练后复测">以人工复核为准·补练后复测</option>
        </select>
        <input class="input" id="tRevNote" maxlength="120" placeholder="复核说明（会显示在学生的测评页）" style="flex:1;min-width:160px" />
        <button class="btn" id="tRevSave">记录复核</button>
      </div>
    </div>`);

    box.innerHTML = rows.join('');
    const ok = $('#tOk', root);
    if (ok) ok.onclick = () => {
      const r = confirmPromote();
      if (r.ok) { toast('已确认突破：境界 +1，经验清零', 'ok'); renderGrowth(); } else toast('没有待确认的申请', 'warn');
    };
    const no = $('#tNo', root);
    if (no) no.onclick = () => {
      const r = rejectPromote();
      if (r.ok) { toast('已驳回（境界与经验未动，请当面说明）', 'ok'); renderGrowth(); } else toast('没有待确认的申请', 'warn');
    };
    const rv = $('#tReview', root);
    if (rv) rv.onclick = () => {
      const tier = $('#tTier', root).value;
      const tierName = { open: '开门', choose: '择路', foundation: '筑基', observe: '未定·观察' }[tier] || tier;
      const note = ($('#tNote', root).value || '').trim();
      const r = teacherReviewV2({ tier, tierName, note });
      if (r.ok) { toast('复核已写入档案', 'ok'); renderGrowth(); } else toast('没有 v2 档案', 'warn');
    };
    $$('[data-pf]', root).forEach(b => b.onclick = () => {
      const r = confirmPortfolio(b.dataset.pf, '教师登记：1 份作品');
      if (r.ok) { toast('作品已登记', 'ok'); renderGrowth(); }
    });
    const rsv = $('#tRevSave', root);
    if (rsv) rsv.onclick = () => {
      const verdict = $('#tVerdict', root).value;
      const note = ($('#tRevNote', root).value || '').trim();
      saveReview({ verdict, note });
      toast('复核已记录', 'ok');
      renderGrowth();
    };
  }

  renderList();
  renderGrowth();
}

/* ---------------- 学生 ---------------- */

function studentView(root) {
  root.innerHTML = `
    <div style="max-width:820px">
      <section class="card">
        <div class="card-h"><div class="card-t">我的作业</div>
          <button class="btn" id="sImportHw">导入作业文件</button></div>
        <div class="card-b" id="sHwList"></div>
      </section>
      <section class="card">
        <div class="card-h"><div class="card-t">怎么交作业</div></div>
        <div class="card-b small muted">
          ① 点「导入作业文件」打开老师发的 .assignment.json → ② 在创作页写剧本（或直接粘贴）→ ③ 回这里点「提交」导出 .submission.json 发回给老师 → ④ 老师批改后再导入成绩文件或查看。全程离线，剧本不出你的电脑。
        </div>
      </section>
    </div>`;

  $('#sImportHw', root).onclick = async () => {
    const files = await pickFile('.json');
    if (!files || !files.length) return;
    const db = sdb();
    let n = 0;
    for (const f of files) {
      try {
        const obj = JSON.parse(f.text);
        if (obj.kind !== 'hw-assignment' || !obj.hw || !obj.hw.id) continue;
        if (!db.hws.some(h => h.id === obj.hw.id)) { db.hws.unshift({ ...obj.hw }); n++; }
      } catch { /* 坏文件跳过 */ }
    }
    save(S_KEY, db);
    toast(n ? `导入 ${n} 个作业` : '没有新作业（可能已导入过）', n ? 'ok' : 'warn');
    renderList();
  };

  function renderList() {
    const db = sdb();
    const box = $('#sHwList', root);
    if (!db.hws.length) { box.innerHTML = `<div class="small muted">还没有作业。点上面「导入作业文件」打开老师发的文件。</div>`; return; }
    box.innerHTML = db.hws.map(hw => {
      const sub = db.subs.find(s => s.hwId === hw.id);
      const st = sub ? (sub.grade ? `已批改 · ${sub.grade.score} 分` : '已提交，等老师批改') : '待完成';
      return `<div style="border:1px solid var(--line,#ddd);border-radius:10px;padding:10px 12px;margin-bottom:10px">
        <div class="row-between"><b>${esc(hw.title)}</b><span class="small">${st}</span></div>
        <div class="small muted" style="margin:4px 0">${esc(hw.req || '无特殊要求')} · 最少 ${hw.minWords} 字${hw.due ? ' · 截止 ' + esc(hw.due) : ''}</div>
        ${sub && sub.grade ? `<div class="small" style="margin:4px 0">评语：${esc(sub.grade.comment || '—')}</div>` : ''}
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button class="btn primary" data-act="do" data-id="${hw.id}">${sub ? '修改并重新提交' : '写这个作业'}</button>
        </div>
      </div>`;
    }).join('');
    $$('button[data-act]', box).forEach(b => { b.onclick = () => doHw(b.dataset.id); });
  }

  async function doHw(id) {
    const db = sdb();
    const hw = db.hws.find(h => h.id === id);
    const sub = db.subs.find(s => s.hwId === id);
    if (!hw) return;
    // 旧作业没有过程要求字段时，按从严默认（都要）
    const needTrace = hw.needTrace !== false;
    const needDeclare = hw.needDeclare !== false;
    const needPledge = hw.needPledge !== false;

    const { sortedScripts } = await import('../store.js');
    const { list: traceList, evidenceOf, integrity } = await import('../process-trace.js');
    const scripts = sortedScripts();

    root.innerHTML = `
      <div style="max-width:820px">
        <div class="row-between" style="margin-bottom:10px"><b>${esc(hw.title)}</b><button class="btn" id="sBack">返回</button></div>
        <div class="small muted" style="margin-bottom:10px">${esc(hw.req || '无特殊要求')} · 最少 ${hw.minWords} 字</div>

        <section class="card"><div class="card-b">
          <div class="field"><label class="field-label">你的名字（提交文件会用）</label>
            <input class="input" id="sName" maxlength="20" value="${esc(sub?.student || '徐锦超')}" /></div>

          <div class="field">
            <label class="field-label">作业正文从哪里来</label>
            <div style="display:flex;gap:16px;flex-wrap:wrap;margin:4px 0 8px">
              <label class="small"><input type="radio" name="sSrc" value="tool" checked /> 用工具里的剧本（有过程记录）</label>
              <label class="small"><input type="radio" name="sSrc" value="paste" /> 从别处粘贴（会如实标记为无过程记录）</label>
            </div>
            <select class="input" id="sPick">${scripts.length
              ? scripts.map(s => `<option value="${esc(s.id)}">${esc(s.title || '未命名剧本')}（${s.episodes ? s.episodes.length : 0} 集）</option>`).join('')
              : '<option value="">工具里还没有剧本——先去创作页写</option>'}</select>
            <textarea class="textarea" id="sScript" rows="16" placeholder="从别处写好的内容可以粘在这里……" hidden></textarea>
            <div class="small muted" style="margin-top:6px">
              用工具里的剧本提交，会自动带上写作过程记录——老师能看到你是怎么一步步写出来的。
              从别处粘贴的，老师那边会显示「无过程记录」，请如实选择。
            </div>
          </div>

          <div class="field"><label class="field-label">当前字数 <span class="field-hint" id="sWc">0 字</span></label></div>

          <div id="sGate" style="margin:10px 0"></div>

          ${needDeclare ? `<div class="field">
            <label class="small"><input type="checkbox" id="sDeclare" />
              <b>AI 使用声明</b>：我确认这份作业中 AI 只用于辅助（查资料/给建议/检查），
              正文与核心创意由我本人完成。AI 用在哪些环节会如实附在提交文件里。</label>
          </div>` : ''}

          ${needPledge ? `<div class="field">
            <label class="small"><input type="checkbox" id="sPledge" />
              <b>原创承诺</b>：这份作业是我本人完成的作品，不是从别处直接搬来的，也不是把 AI 生成的内容直接当自己的交。</label>
          </div>` : ''}

          <div class="row-between">
            <span class="small muted">提交文件会自动带上过程记录、AI 使用声明与贡献比例。</span>
            <button class="btn primary" id="sSubmit">导出提交文件</button>
          </div>
          <div class="row-between" style="margin-top:8px">
            <span class="small muted">写完想听听导演怎么说他？</span>
            <button class="btn" id="sReview">🎬 AI 导演审稿</button>
          </div>
          <div id="sReviewOut" style="display:none;margin-top:10px"></div>
        </div></section>
      </div>`;
    $('#sBack', root).onclick = () => { root.innerHTML = ''; studentView(root); };

    const ta = $('#sScript', root);
    const pick = $('#sPick', root);
    const gate = $('#sGate', root);
    const srcOf = () => (document.querySelector('input[name="sSrc"]:checked') || {}).value || 'tool';

    const curScript = () => {
      if (srcOf() !== 'tool') return null;
      const sid = pick.value;
      return scripts.find(s => s.id === sid) || null;
    };
    const curText = () => {
      if (srcOf() === 'paste') return ta.value;
      const s = curScript();
      if (!s || !Array.isArray(s.episodes)) return '';
      return s.episodes.map(e => (e && e.content) || '').filter(Boolean).join('\n\n');
    };
    const curTrace = async () => {
      const s = curScript();
      return s ? await traceList(s.id) : [];
    };

    /** 提交闸门：实时显示还差什么，缺一项就交不了 */
    const refreshGate = async () => {
      const text = curText();
      const words = wordCount(text);
      $('#sWc', root).textContent = words + ' 字';
      const rows = await curTrace();
      const check = integrity(rows, words);
      const items = [];
      const ok = (b) => b ? '✓' : '✗';
      const c = (b) => b ? 'var(--ok,#3a7)' : 'var(--danger,#c44)';
      items.push(`<div style="color:${c(words >= (hw.minWords || 0))}">${ok(words >= (hw.minWords || 0))} 字数 ${words}/${hw.minWords || 0}</div>`);
      if (needTrace) {
        const enough = srcOf() === 'tool' ? rows.length >= 3 : false;
        items.push(`<div style="color:${c(enough)}">${ok(enough)} 过程记录 ${srcOf() === 'tool' ? rows.length : 0}/3 次保存${srcOf() === 'paste' ? '（粘贴来源无过程记录）' : ''}</div>`);
      }
      if (needDeclare) items.push(`<div style="color:${c($('#sDeclare', root).checked)}">${ok($('#sDeclare', root).checked)} AI 使用声明</div>`);
      if (needPledge) items.push(`<div style="color:${c($('#sPledge', root).checked)}">${ok($('#sPledge', root).checked)} 原创承诺</div>`);
      gate.innerHTML = `<div class="small" style="border-left:3px solid var(--line,#ddd);padding:6px 10px;background:var(--bg-soft,#f7f8fa);border-radius:6px">
        <b>提交前检查</b>${items.join('')}
        <div class="muted" style="margin-top:4px">${esc(check.summary)}</div>
      </div>`;
    };

    document.querySelectorAll('input[name="sSrc"]').forEach(r => {
      r.onchange = () => {
        const paste = srcOf() === 'paste';
        pick.hidden = paste;
        ta.hidden = !paste;
        refreshGate();
      };
    });
    pick.onchange = refreshGate;
    ta.oninput = refreshGate;
    ['sDeclare', 'sPledge'].forEach(id => { const el = $('#' + id, root); if (el) el.onchange = refreshGate; });
    refreshGate();

    $('#sSubmit', root).onclick = async () => {
      const script = curText();
      const words = wordCount(script);
      const student = ($('#sName', root).value || '').trim() || '无名';
      const src = srcOf();
      const rows = await curTrace();
      const declared = needDeclare ? !!$('#sDeclare', root).checked : true;
      const pledged = needPledge ? !!$('#sPledge', root).checked : true;

      // —— 闸门：缺一项就交不了，说清缺什么 ——
      if (words < (hw.minWords || 0)) { toast(`还差 ${hw.minWords - words} 字才到最低要求`, 'warn'); return; }
      if (needTrace && rows.length < 3) {
        toast(src === 'paste'
          ? '这份作业要求过程记录，粘贴的内容没有过程记录。请在工具里写，或找老师说明情况。'
          : `过程记录只有 ${rows.length} 次，还差 ${3 - rows.length} 次保存——回到创作页继续写、多存几次。`, 'warn');
        return;
      }
      if (needDeclare && !declared) { toast('请先勾选 AI 使用声明', 'warn'); return; }
      if (needPledge && !pledged) { toast('请先勾选原创承诺', 'warn'); return; }

      const startedAt = sub?.startedAt || Date.now();
      const evidence = evidenceOf(rows, words);
      if (src === 'paste') {
        evidence.level = 'doubt';
        evidence.source = 'paste';
        evidence.flags = [{ code: 'EXTERNAL', text: '学生声明正文来自工具外部粘贴，无过程记录可核验' }];
        evidence.summary = '外部粘贴，无过程记录';
      } else {
        evidence.source = 'tool';
      }

      // AI 使用台账：把这次作业涉及的 AI 调用一并带上
      let ledger = [];
      try {
        const L = await import('../ai-ledger.js');
        ledger = await L.list(curScript() ? curScript().id : '');
      } catch { /* 台账读不到不影响提交 */ }

      const rec = {
        kind: 'hw-submission', hwId: hw.id, hwTitle: hw.title, student, script, words,
        aiCalls: sub?.aiCalls || ledger.length || 0,
        startedAt, submittedAt: Date.now(),
        declared, pledged,
        evidence,
        aiLedger: ledger.slice(0, 100).map(e => ({
          at: e.at, stageLabel: e.stageLabel, boundary: e.boundary,
          model: e.model, outChars: e.outChars, adoption: e.adoption
        })),
        aigc: { declared: true, note: '本作品创作过程中使用了 AI 辅助（剧作间：结构建议/诊断反馈），核心创意、正文写作与最终修改由作者本人完成。' }
      };
      download(`提交-${hw.title}-${student}.submission.json`, JSON.stringify(rec, null, 2), 'application/json');
      const g = growth();
      save(G_KEY, { works: g.works, words: g.words + words, updated: Date.now() });
      const d2 = sdb();
      d2.subs = d2.subs.filter(s => s.hwId !== id);
      d2.subs.push({ hwId: id, student, script, words, aiCalls: rec.aiCalls, submittedAt: rec.submittedAt, grade: sub?.grade || null });
      save(S_KEY, d2);
      toast('提交文件已导出——发给老师', 'ok');
      studentView(root);
    };
    $('#sReview', root).onclick = () => {
      const body = curText();
      if (!body.trim()) { toast('先写点内容再请导演看', 'warn'); return; }
      const out = $('#sReviewOut', root);
      out.style.display = 'block';
      directorReview(body,
        (text) => {
          out.innerHTML = `<section class="card"><div class="card-h"><div class="card-t">🎬 导演的诊断</div></div><div class="card-b"><div style="white-space:pre-wrap;line-height:1.75">${esc(text)}</div></div></section>`;
        },
        (e) => {
          out.style.display = 'none';
          toast('导演暂时不在（' + (e?.message || 'AI 未配置或网络问题') + '），稍后再试', 'warn');
        });
    };
  }

  renderList();
}

/* ---------------- 红队训练（负AI：抓出AI埋的错误） ----------------
 * 创新维度的尖刀："没人敢做的负AI"——零配置AI不代写，而是故意埋错当靶子。
 * 学生抓幻觉/直给台词/无价值转折，练出真眼力。命中数计入成长档案。 */

const RED_SYS = '你是「红队教官」。生成一个 300-450 字的中文短剧本片段，要求看起来专业流畅，但其中恰好埋入 3 处典型错误，类型固定为：①幻觉道具（剧情里出现前文不存在/不可能的道具或设定）②直给台词（角色把本该藏着的话直接说出口，毫无潜台词）③死场景（一场没有价值转折的戏：开头情绪和结尾完全一样，删掉不影响剧情）。\n只输出 JSON（不要 markdown 代码块、不要任何其他文字），结构：\n{"fragment":"剧本片段全文","errors":[{"type":"幻觉道具|直给台词|死场景","quote":"错误处的原文引用（15-30字，逐字来自fragment）","why":"为什么这是错误（一句话）"}]}\nquote 必须逐字复制 fragment 里的连续文字，方便系统自动比对。';

function rtKey() { return 'studio:hw:redteam'; }
function rtLoad() { return load(rtKey(), { rounds: 0, hits: 0, history: [] }); }

function redTeamView(root) {
  root.innerHTML = `
    <div style="max-width:820px">
      <section class="card">
        <div class="card-h"><div class="card-t">红队训练 · 抓出 AI 埋的错</div><span class="small muted">AI 会一本正经地写一段有 3 处错误的剧本——你的任务是全部揪出来</span></div>
        <div class="card-b">
          <div class="small" style="line-height:1.9;margin-bottom:12px">
            真实编剧行业里，最贵的能力是<b>「看得出问题」</b>。这个训练反过来练它：AI 按要求埋入 <b>恰好 3 处错误</b>——
            ① 幻觉道具（前文不存在的东西）② 直给台词（该藏的话说出来了）③ 死场景（情绪没翻转的废话戏）。
            找到它们，你就有了审稿人的眼睛。
          </div>
          <div class="row-between">
            <span class="small muted">已训练 ${rtLoad().rounds} 轮 · 累计命中 ${rtLoad().hits}/3 · ${rtLoad().rounds ? '平均 ' + Math.round(rtLoad().hits / rtLoad().rounds * 100 / 3) + '%' : ''}</span>
            <button class="btn primary" id="rtGen">🎬 生成红队片段</button>
          </div>
        </div>
      </section>
      <div id="rtArea"></div>
    </div>`;

  $('#rtGen', root).onclick = async () => {
    const area = $('#rtArea', root);
    area.innerHTML = `<section class="card"><div class="card-b" style="text-align:center;padding:18px">
      <div class="small muted">红队教官正在埋雷……</div>
      <div style="margin:12px auto 0;width:42px;height:42px;border:3px solid var(--line,#ddd);border-top-color:var(--accent,#888);border-radius:50%;animation:spin 0.9s linear infinite"></div></div></section>`;
    let data = null, lastErr = null;
    for (let i = 0; i < 2 && !data; i++) {
      try {
        const out = await chat({ system: RED_SYS, user: '生成这一轮的红队片段。', maxTokens: 1600, temperature: 0.9 });
        const m = out.match(/\{[\s\S]*\}/);
        data = JSON.parse(m ? m[0] : out);
        if (!data.fragment || !Array.isArray(data.errors) || data.errors.length !== 3) data = null;
      } catch (e) { lastErr = e; }
    }
    if (!data) {
      area.innerHTML = `<section class="card"><div class="card-b small">教官掉线了（${esc(String(lastErr?.message || lastErr || '未知错误')).slice(0, 80)}）——稍后再试。</div></section>`;
      return;
    }
    showQuiz(root, area, data);
  };
}

function showQuiz(root, area, data) {
  area.innerHTML = `
    <section class="card">
      <div class="card-h"><div class="card-t">红队片段 · 找出 3 处错误</div></div>
      <div class="card-b">
        <div style="white-space:pre-wrap;line-height:1.9;border:1px solid var(--line,#ddd);border-radius:10px;padding:14px">${esc(data.fragment)}</div>
        <div class="small muted" style="margin:10px 0">对每处错误：粘贴/改写它在片段里的原文（15-30字），再写一句为什么错。</div>
        ${[0, 1, 2].map(i => `
          <div style="border:1px dashed var(--line,#ddd);border-radius:10px;padding:10px;margin-bottom:8px">
            <div class="field" style="margin-bottom:6px"><label class="field-label">错误 ${i + 1} · 原文引用</label>
              <input class="input" id="rtQ${i}" placeholder="从片段里复制你觉得有问题的那句" /></div>
            <div class="field" style="margin-bottom:0"><label class="field-label">为什么错</label>
              <input class="input" id="rtW${i}" placeholder="例：这个道具前面没出现过，属于幻觉道具" /></div>
          </div>`).join('')}
        <button class="btn primary" id="rtSubmit">提交我的侦查报告</button>
      </div>
    </section>`;
  $('#rtSubmit', area).onclick = () => {
    let hits = 0;
    const marks = data.errors.map(e => {
      const q = ($(`#rtQ${data.errors.indexOf(e)}`, area)?.value || '') + ($(`#rtW${data.errors.indexOf(e)}`, area)?.value || '');
      const key = e.quote.slice(4, Math.max(8, Math.min(e.quote.length - 2, 14)));
      const hit = q.includes(key.slice(0, 6)) || (q.length > 4 && e.quote.includes(q.slice(0, 8)));
      if (hit) hits++;
      return { ...e, hit };
    });
    const rt = rtLoad();
    rt.rounds++; rt.hits += hits;
    rt.history = (rt.history || []).concat([{ at: Date.now(), hits }]).slice(-30);
    localStorage.setItem(rtKey(), JSON.stringify(rt));
    area.innerHTML = `
      <section class="card">
        <div class="card-h"><div class="card-t">侦查报告 · 命中 ${hits}/3</div><span class="small muted">${hits === 3 ? '全部命中——你有审稿人的眼睛。' : hits >= 2 ? '不错，差一点全中。' : '继续练，眼力是磨出来的。'}</span></div>
        <div class="card-b">
          ${marks.map(m => `
            <div style="border-left:3px solid ${m.hit ? '#2e9e5b' : '#c33'};padding:6px 10px;margin-bottom:8px">
              <b>${m.hit ? '✓ 命中' : '✗ 漏检/偏差'} · ${esc(m.type)}</b>
              <div class="small" style="margin:3px 0">原文：「${esc(m.quote)}」</div>
              <div class="small muted">${esc(m.why)}</div>
            </div>`).join('')}
          <div class="row-between" style="margin-top:10px">
            <span class="small muted">命中已计入成长档案（${rt.rounds} 轮 · 累计 ${rt.hits}/3）。</span>
            <button class="btn" id="rtAgain">再来一轮</button>
          </div>
        </div>
      </section>`;
    $('#rtAgain', area).onclick = () => redTeamView(root);
  };
}

/* ---------------- 成长档案 ---------------- */

function growthView(root) {
  const g = growth();
  const sd = sdb();
  const rt = rtLoad();
  const graded = sd.subs.filter(s => s.grade);
  const avg = graded.length ? Math.round(graded.reduce((a, s) => a + (Number(s.grade.score) || 0), 0) / graded.length) : null;
  root.innerHTML = `
    <div style="max-width:820px">
      <section class="card">
        <div class="card-h"><div class="card-t">编剧成长档案</div><span class="small muted">数据全在本机，参赛实测数据从这里长</span></div>
        <div class="card-b">
          <div style="display:flex;gap:12px;flex-wrap:wrap;text-align:center">
            ${[['累计作品', g.works + ' 部'], ['累计字数', g.words + ' 字'], ['提交作业', sd.subs.length + ' 次'], ['平均分', avg === null ? '—' : avg + ' 分'], ['红队命中率', rt.rounds ? Math.round(rt.hits / rt.rounds / 3 * 100) + '%' : '—']].map(x =>
              `<div style="flex:1;min-width:110px;border:1px solid var(--line,#ddd);border-radius:10px;padding:12px">
                <div class="small muted">${x[0]}</div><div style="font-size:22px;font-weight:700;margin-top:4px">${x[1]}</div></div>`).join('')}
          </div>
          <div class="row-between" style="margin-top:14px">
            <span class="small muted">每完成一部作品点一下，档案就长一格。红队命中率在「🥊 红队训练」里累积。</span>
            <button class="btn" id="gAdd">记录一次创作</button>
          </div>
        </div>
      </section>
      <section class="card">
        <div class="card-h"><div class="card-t">提交历史</div></div>
        <div class="card-b" id="gHist"></div>
      </section>
    </div>`;
  $('#gAdd', root).onclick = () => {
    const words = Number(prompt('这次作品多少字？') || 0);
    if (!words) return;
    const gg = growth();
    save(G_KEY, { works: gg.works + 1, words: gg.words + words, updated: Date.now() });
    toast('档案 +1', 'ok');
    growthView(root);
  };
  const hist = sd.subs.slice().sort((a, b) => b.submittedAt - a.submittedAt);
  $('#gHist', root).innerHTML = hist.length ? hist.map(s => {
    const hw = sd.hws.find(h => h.id === s.hwId);
    return `<div class="row-between" style="border-bottom:1px dashed var(--line,#ddd);padding:8px 0">
      <span>${esc(hw ? hw.title : '作业')} · ${esc(s.student || '')}</span>
      <span class="small muted">${s.words} 字 · ${fmtDate(s.submittedAt, true)} · ${s.grade ? s.grade.score + ' 分' : '待批改'}</span></div>`;
  }).join('') : `<div class="small muted">还没有提交记录。</div>`;
}

/* ---------------- 入口 ---------------- */

export function mount(root, { tab } = {}) {
  const r = tab === 'student' ? 'student' : tab === 'growth' ? 'growth' : tab === 'redteam' ? 'redteam' : role();
  root.innerHTML = `
    <div class="chips" id="roleChips" style="margin-bottom:14px">
      ${[['teacher', '教师视角'], ['student', '学生视角'], ['redteam', '红队训练'], ['growth', '成长档案']].map(x =>
        `<button type="button" class="chip ${r === x[0] ? 'on' : ''}" data-r="${x[0]}">${x[0] === 'teacher' ? '👩‍🏫 ' : x[0] === 'student' ? '🎓 ' : x[0] === 'redteam' ? '🥊 ' : '📈 '}${x[1]}</button>`).join('')}
    </div>
    <div id="hwBody"></div>`;
  const body = $('#hwBody', root);
  if (r === 'student') studentView(body);
  else if (r === 'redteam') redTeamView(body);
  else if (r === 'growth') growthView(body);
  else teacherView(body);
  localStorage.setItem(ROLE_KEY, r);
  $$('#roleChips .chip', root).forEach(c => {
    c.onclick = () => {
      localStorage.setItem(ROLE_KEY, c.dataset.r);
      mount(root, { tab: c.dataset.r });
    };
  });
  return { unmount() { /* 无定时器 */ } };
}
