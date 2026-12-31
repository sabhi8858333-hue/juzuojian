/**
 * 意见反馈。
 *
 * 任何人都能匿名提交（不需要注册），反馈存到云端，只有作者能用口令取回。
 * 剧本内容不会被上传——这里只收"用得怎么样"。
 */
import { esc, $, toast, download, copyText, confirmDialog, openModal } from '../ui.js';
import { cloudReady, submitFeedback, fetchFeedback, savedToken, rememberToken } from '../cloud.js';
import { isShared } from '../welcome.js';
import { isStaticHost } from '../ai.js';
import { state, setMeta } from '../store.js';
import { listSubs } from '../creation-task.js';
import { all as dbAll, del as dbDel } from '../db.js';
import { feedbackToTsv } from '../metrics.js';
import {
  TRIAL_MODULES_V54, getTelemetry, collectTrialRecords, buildTrialCsv, buildUsageEvidenceMarkdown
} from '../usage-telemetry.js';

export const TITLE = '意见反馈';
export const SUBTITLE = '哪里不顺手、想要什么，直接说';

const VERSION = '1.2.0';
const CATEGORIES = ['功能建议', '遇到 bug', '内容质量', '界面不好用', '其他'];
const RATING_LABEL = { 1: '很难用', 2: '不太好', 3: '一般', 4: '挺好', 5: '很好用' };
const MY_KEY = 'studio:myFeedback';

function readMine() {
  try {
    const arr = JSON.parse(localStorage.getItem(MY_KEY) || '[]');
    return Array.isArray(arr) ? arr : [];
  } catch { return []; }
}

function saveMine(row) {
  try {
    const arr = readMine();
    arr.unshift(row);
    localStorage.setItem(MY_KEY, JSON.stringify(arr.slice(0, 20)));
  } catch { /* ignore */ }
}

function fmt(ts) {
  try {
    return new Date(ts).toLocaleString('zh-CN', { hour12: false, month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  } catch { return String(ts || ''); }
}

export function mount(root) {
  let rating = 0;
  let cat = CATEGORIES[0];
  let busy = false;
  let rows = [];

  const shared = isShared();
  const cloudOk = cloudReady();

  root.innerHTML = `
    <div style="max-width:780px">
      <section class="card" id="localTelemetryCard" style="margin-bottom:18px">
        <div class="card-h">
          <div class="card-t">教学试用问卷与匿名运行统计<span class="badge">本机离线可用</span></div>
          <span class="small muted" id="fbTrialStat">读取中…</span>
        </div>
        <div class="card-b">
          <div class="telemetry-grid" id="fbTeleMetrics"></div>
          <div class="row" style="gap:8px;flex-wrap:wrap;margin-top:12px">
            <button class="btn btn-sm btn-primary" id="btnFbOpenTrial" type="button">填写教学试用问卷（8 题）</button>
            <button class="btn btn-sm" id="btnFbExportTrialCsv" type="button">导出问卷汇总（CSV）</button>
            <button class="btn btn-sm" id="btnFbExportEvidenceMd" type="button">导出运行与试用报告（MD）</button>
          </div>
          <div class="small muted" style="margin-top:8px;line-height:1.75">
            全程存在当前浏览器（不联网上报、不含剧本正文）。在班级实训后可在此直接收集同学问卷并导出 CSV / Markdown 存档。
          </div>
        </div>
      </section>

      ${!shared ? `<div class="notice block" style="margin-bottom:16px">
        <b>这里是本机版。</b>云服务只认发布域名，所以在这台电脑上提交不了反馈。
        想让反馈真正发出去，请打开在线版：<b>juzuojian.app.workbuddy.host</b>。
      </div>` : ''}
      ${shared && isStaticHost() ? `<div class="notice block" style="margin-bottom:16px">
        当前为公开免密码镜像站，上方「教学试用问卷（8 题）与匿名运行统计」全程离线可用并支持一键导出 CSV / Markdown 存档；云端留言收集仅在 WorkBuddy 托管版启用。
      </div>` : shared && !cloudOk ? `<div class="notice block" style="margin-bottom:16px">
        云服务脚本没加载出来（可能是网络或缓存），刷新页面再试；下面的内容不会丢。
      </div>` : ''}

      <section class="card">
        <div class="card-h">
          <div class="card-t">说两句</div>
          <span class="small muted">匿名，不用登录</span>
        </div>
        <div class="card-b">
          <div class="field">
            <label class="field-label">整体用起来怎么样</label>
            <div class="rate-row" id="rateRow">
              ${[1, 2, 3, 4, 5].map(n => `<button type="button" class="rate-star" data-v="${n}" aria-label="${n} 星">★</button>`).join('')}
              <span class="rate-label" id="rateLabel">点一下星星</span>
            </div>
          </div>

          <div class="field">
            <label class="field-label">是哪一类</label>
            <div class="chips" id="catChips">
              ${CATEGORIES.map((c, i) => `<button type="button" class="chip ${i === 0 ? 'on' : ''}" data-c="${esc(c)}">${esc(c)}</button>`).join('')}
            </div>
          </div>

          <div class="field">
            <label class="field-label">具体说说 <span class="field-hint">越具体越有用，比如"精读批注第 3 场判错了"</span></label>
            <textarea class="textarea" id="fbText" rows="6" maxlength="1000"
              placeholder="哪里卡住了、哪句话看不懂、希望加什么功能……&#10;不要贴剧本正文，说清楚问题就行。&#10;&#10;顺手也说说：① 选 AI 模型时纠结过吗（哪个场景不知道用哪个）？② 想不想要「随机脑洞直接生成 300 字开篇」？"></textarea>
            <div class="row-between" style="margin-top:6px">
              <span class="small muted">提交后会存到云端，只有作者看得到，不会公开。</span>
              <span class="small muted" id="fbCount">0 / 1000</span>
            </div>
          </div>

          <div class="field" style="margin-bottom:0">
            <label class="field-label">想收到回复就留个联系方式 <span class="field-hint">选填，微信/邮箱都行</span></label>
            <input class="input" id="fbContact" maxlength="120" placeholder="例如：微信 xxx 或 xx@qq.com">
          </div>
        </div>
        <div class="card-f">
          <button class="btn btn-primary" id="btnSubmit" ${(!shared || !cloudOk) ? 'disabled' : ''}>提交反馈</button>
          <button class="btn" id="btnCopyFb">复制内容</button>
          <span class="small muted" id="fbHint">${shared ? '感谢你花这一分钟' : '本机版只能复制，发不出去'}</span>
        </div>
      </section>

      <section class="card mt-18" id="mineCard" hidden>
        <div class="card-h">
          <div class="card-t">这台设备提过的</div>
          <span class="small muted">只存在你的浏览器</span>
        </div>
        <div class="card-b" id="mineList"></div>
      </section>

      <section class="card mt-18">
        <div class="card-h">
          <div class="card-t">作者入口</div>
          <span class="small muted">看别人提了什么</span>
        </div>
        <div class="card-b">
          <div class="row" style="gap:8px;flex-wrap:wrap">
            <input class="input" id="adminToken" type="password" placeholder="管理口令" style="flex:1 1 200px" autocomplete="off">
            <button class="btn" id="btnAdmin">查看意见</button>
            <button class="btn btn-ghost btn-sm" id="btnForget">清除口令</button>
          </div>
          <div class="small muted" style="margin-top:8px">口令只存在这台设备；忘了就找部署的人要。</div>
          <div id="adminPanel" style="margin-top:14px"></div>
        </div>
      </section>
    </div>
  `;

  const rateRow = $('#rateRow', root), rateLabel = $('#rateLabel', root);
  const fbText = $('#fbText', root), fbContact = $('#fbContact', root), fbCount = $('#fbCount', root);
  const btnSubmit = $('#btnSubmit', root), fbHint = $('#fbHint', root);
  const mineCard = $('#mineCard', root), mineList = $('#mineList', root);

  function paintRate() {
    rateRow.querySelectorAll('.rate-star').forEach(b => {
      b.classList.toggle('on', Number(b.dataset.v) <= rating);
    });
    rateLabel.textContent = rating ? RATING_LABEL[rating] : '点一下星星';
  }

  rateRow.addEventListener('click', e => {
    const b = e.target.closest('[data-v]');
    if (!b) return;
    rating = Number(b.dataset.v);
    paintRate();
  });

  $('#catChips', root).addEventListener('click', e => {
    const c = e.target.closest('[data-c]');
    if (!c) return;
    cat = c.dataset.c;
    $('#catChips', root).querySelectorAll('.chip').forEach(x => x.classList.toggle('on', x === c));
  });

  fbText.addEventListener('input', () => {
    fbCount.textContent = `${fbText.value.length} / 1000`;
  });

  function draft() {
    return [
      `评分：${rating ? rating + ' 星（' + RATING_LABEL[rating] + '）' : '未评'}`,
      `类别：${cat}`,
      `内容：${fbText.value.trim()}`,
      fbContact.value.trim() ? `联系方式：${fbContact.value.trim()}` : '',
      `页面：${location.hash || '#/feedback'}`,
      `版本：${VERSION}`
    ].filter(Boolean).join('\n');
  }

  $('#btnCopyFb', root).addEventListener('click', () => {
    if (!fbText.value.trim() && !rating) { toast('先写两句再复制', 'warn'); return; }
    copyText(draft());
  });

  function renderMine() {
    const arr = readMine();
    mineCard.hidden = arr.length === 0;
    mineList.innerHTML = arr.map(r => `
      <div class="fb-mine">
        <div class="fb-mine-h">
          <span class="fb-stars">${'★'.repeat(r.rating || 0)}${'☆'.repeat(5 - (r.rating || 0))}</span>
          <span class="small muted">${esc(r.category || '')} · ${fmt(r.at)}</span>
        </div>
        <div class="fb-mine-b">${esc(r.content || '')}</div>
      </div>`).join('');
  }

  btnSubmit.addEventListener('click', async () => {
    if (busy) return;
    if (!rating) { toast('先点个星星，让我知道大概怎么样', 'warn'); rateRow.scrollIntoView({ block: 'center' }); return; }
    const text = fbText.value.trim();
    if (text.length < 5) { toast('再多写几个字吧，五个字以上', 'warn'); fbText.focus(); return; }

    busy = true;
    btnSubmit.disabled = true;
    btnSubmit.textContent = '提交中…';
    try {
      await submitFeedback({
        rating, category: cat, content: text,
        contact: fbContact.value.trim() || null,
        page: location.hash || '#/feedback',
        version: VERSION
      });
      saveMine({ at: Date.now(), rating, category: cat, content: text });
      renderMine();
      fbText.value = '';
      fbContact.value = '';
      fbCount.textContent = '0 / 1000';
      fbHint.textContent = '收到了，谢谢。你的意见作者能看到。';
      toast('反馈已提交，谢谢', 'ok');
    } catch (e) {
      fbHint.textContent = e.message || '提交失败';
      toast(e.message || '提交失败', 'err');
    } finally {
      busy = false;
      btnSubmit.disabled = false;
      btnSubmit.textContent = '提交反馈';
    }
  });

  /* ---------- 作者入口 ---------- */
  const adminToken = $('#adminToken', root), adminPanel = $('#adminPanel', root);

  function statHtml(list) {
    const n = list.length;
    const avg = n ? (list.reduce((s, r) => s + (Number(r.rating) || 0), 0) / n) : 0;
    const counts = {};
    list.forEach(r => { counts[r.category] = (counts[r.category] || 0) + 1; });
    const cats = Object.entries(counts).sort((a, b) => b[1] - a[1]);
    return `
      <div class="fb-stats">
        <div><b>${n}</b><span>条意见</span></div>
        <div><b>${avg ? avg.toFixed(1) : '-'}</b><span>平均分</span></div>
        <div><b>${n ? fmt(list[0].created_at) : '-'}</b><span>最近一条</span></div>
      </div>
      ${cats.length ? `<div class="fb-cats">${cats.map(([c, k]) => `<span>${esc(c)} ${k}</span>`).join('')}</div>` : ''}
      ${n ? `<div class="row" style="margin-top:10px"><button class="btn btn-sm" id="btnExportFb">导出 CSV</button></div>` : ''}
    `;
  }

  function listHtml(list) {
    if (!list.length) return `<div class="empty" style="padding:28px 10px"><div class="empty-t">还没有意见</div><div class="empty-d">口令不对，或者确实还没人提。</div></div>`;
    return list.map(r => `
      <article class="fb-item">
        <div class="fb-item-h">
          <span class="fb-stars">${'★'.repeat(Number(r.rating) || 0)}${'☆'.repeat(5 - (Number(r.rating) || 0))}</span>
          <span class="badge">${esc(r.category || '其他')}</span>
          <span class="small muted">${fmt(r.created_at)}</span>
        </div>
        <div class="fb-item-b">${esc(r.content || '')}</div>
        ${r.contact ? `<div class="fb-contact">联系方式：${esc(r.contact)}</div>` : ''}
        ${r.page ? `<div class="small muted">来自：${esc(r.page)} · v${esc(r.version || '?')}</div>` : ''}
      </article>`).join('');
  }

  async function loadFeedback(token) {
    adminPanel.innerHTML = `<div class="small muted">正在取…</div>`;
    try {
      rows = await fetchFeedback(token);
      rememberToken(token);
      adminToken.value = token;
      adminPanel.innerHTML = statHtml(rows) + `<div class="fb-list">${listHtml(rows)}</div>`;
    } catch (e) {
      adminPanel.innerHTML = `<div class="notice block">取不到意见：${esc(e.message || e)}</div>`;
    }
  }

  $('#btnAdmin', root).addEventListener('click', () => {
    const t = adminToken.value.trim();
    if (!t) { toast('先填管理口令', 'warn'); adminToken.focus(); return; }
    loadFeedback(t);
  });

  $('#btnForget', root).addEventListener('click', async () => {
    const ok = await confirmDialog({ title: '清除口令', message: '只是把这台设备记住的口令删掉，不会删除任何意见。', confirmText: '清除' });
    if (!ok) return;
    rememberToken('');
    adminToken.value = '';
    adminPanel.innerHTML = '';
    toast('已清除', 'ok');
  });

  /* 导出 CSV（在作者面板里；委托到面板容器，避免重复挂载时叠加监听） */
  adminPanel.addEventListener('click', e => {
    if (!e.target.closest('#btnExportFb') || !rows.length) return;
    const head = ['时间', '评分', '类别', '内容', '联系方式', '页面', '版本'];
    const line = r => [fmt(r.created_at), r.rating, r.category, r.content, r.contact || '', r.page || '', r.version || '']
      .map(v => `"${String(v == null ? '' : v).replace(/"/g, '""')}"`).join(',');
    download(`意见反馈-${new Date().toISOString().slice(0, 10)}.csv`, '\ufeff' + [head.join(','), ...rows.map(line)].join('\r\n'), 'text/csv;charset=utf-8');
    toast('已导出 CSV', 'ok');
  });

  paintRate();
  renderMine();

  /* ---------- 本机试用问卷与匿名统计面板 ---------- */
  async function refreshTelemetryPanel() {
    const tele = getTelemetry();
    const recs = await collectTrialRecords();
    const statEl = $('#fbTrialStat', root);
    if (statEl) statEl.textContent = `已存问卷 ${recs.length} 份`;
    const grid = $('#fbTeleMetrics', root);
    if (grid) {
      grid.innerHTML = `
        <div class="kpi-mini"><span class="small muted">活跃天数 / 会话</span><b>${tele.activeDays.length || 1} 天 / ${tele.sessions || 1} 次</b></div>
        <div class="kpi-mini"><span class="small muted">核心操作累计</span><b>${tele.totalActions} 次</b></div>
        <div class="kpi-mini"><span class="small muted">本机剧本 / 提交</span><b>${(state.scripts || []).length} 部 / ${listSubs().length} 份</b></div>
        <div class="kpi-mini"><span class="small muted">已收集试用问卷</span><b>${recs.length} 份</b></div>`;
    }
  }
  refreshTelemetryPanel();

  $('#btnFbOpenTrial', root).addEventListener('click', () => {
    const radios = (name, opts) => opts.map(v =>
      `<label style="display:inline-flex;align-items:center;gap:6px;margin:4px 14px 0 0"><input type="radio" name="${name}" value="${esc(v)}"> ${esc(v)}</label>`).join('');
    const mods = TRIAL_MODULES_V54.map(v =>
      `<label style="display:inline-flex;align-items:center;gap:6px;margin:4px 14px 0 0"><input type="checkbox" name="fbTfMod" value="${esc(v)}"> ${esc(v)}</label>`).join('');
    const m = openModal({
      title: '教学试用反馈问卷（本机保存）',
      width: 560,
      body: `
        <div class="field"><label class="field-label">1. 用了多久</label>${radios('fbTfDur', ['1 周内', '1-4 周', '1 个月以上'])}</div>
        <div class="field"><label class="field-label">2. 用它完成了几份作业</label><input class="input mono" id="fbTfTasks" type="number" min="0" max="99" value="1" style="width:130px"></div>
        <div class="field"><label class="field-label">3. 相比以前的方式，整理与改稿时间节省了</label>${radios('fbTfSave', ['没节省', '30% 以下', '30%-50%', '50% 以上'])}</div>
        <div class="field"><label class="field-label">4. 最有帮助的模块（可多选）</label>${mods}</div>
        <div class="row" style="gap:10px;flex-wrap:wrap">
          <div class="field" style="flex:1;min-width:160px"><label class="field-label">5. 满意度（1-10 分）</label><input class="input mono" id="fbTfSat" type="number" min="1" max="10" value="9"></div>
          <div class="field" style="flex:1;min-width:160px"><label class="field-label">6. 推荐意愿（0-10 分）</label><input class="input mono" id="fbTfNps" type="number" min="0" max="10" value="9"></div>
        </div>
        <div class="field"><label class="field-label">7. 遇到的问题（选填）</label><textarea class="textarea" id="fbTfIssue" rows="2" placeholder="哪一步不顺手"></textarea></div>
        <div class="field"><label class="field-label">8. 改进建议（选填）</label><textarea class="textarea" id="fbTfSuggest" rows="2" placeholder="希望增加或调整什么"></textarea></div>
        <div class="field" style="margin-bottom:0"><label class="field-label">提交者（可留空匿名）</label><input class="input" id="fbTfName" placeholder="姓名或班级昵称"></div>`,
      footer: `<button class="btn btn-sm" data-close>取消</button><button class="btn btn-sm btn-primary" id="btnFbSaveTrial">保存到本机</button>`
    });
    const box = m.el || document;
    $('#btnFbSaveTrial', box).onclick = async () => {
      const dur = box.querySelector('input[name="fbTfDur"]:checked');
      const save = box.querySelector('input[name="fbTfSave"]:checked');
      const tasks = Number($('#fbTfTasks', box).value);
      const sat = Number($('#fbTfSat', box).value);
      const nps = Number($('#fbTfNps', box).value);
      if (!dur) { toast('第 1 题请选择使用时长', 'warn'); return; }
      if (!save) { toast('第 3 题请选择节省程度', 'warn'); return; }
      if (!Number.isFinite(sat) || sat < 1 || sat > 10) { toast('满意度请填 1-10', 'warn'); return; }
      if (!Number.isFinite(nps) || nps < 0 || nps > 10) { toast('推荐意愿请填 0-10', 'warn'); return; }
      const rec = {
        id: 'trial-feedback:' + Date.now(),
        submittedAt: Date.now(),
        duration: dur.value,
        tasks: Math.max(0, Math.round(tasks || 0)),
        timeSaved: save.value,
        modules: [...box.querySelectorAll('input[name="fbTfMod"]:checked')].map(x => x.value),
        satisfaction: Math.round(sat),
        nps: Math.round(nps),
        issue: $('#fbTfIssue', box).value.trim(),
        suggest: $('#fbTfSuggest', box).value.trim(),
        name: $('#fbTfName', box).value.trim()
      };
      await setMeta(rec.id, rec);
      try {
        const rowsAll = await dbAll('meta');
        const olds = rowsAll.filter(r => String(r.id || '').startsWith('trial-feedback:'))
          .sort((a, b) => ((b.value && b.value.submittedAt) || 0) - ((a.value && a.value.submittedAt) || 0));
        for (const old of olds.slice(50)) await dbDel('meta', old.id);
      } catch { /* ignore */ }
      const tsv = feedbackToTsv(rec);
      copyText(tsv);
      m.close?.();
      await refreshTelemetryPanel();
      toast('问卷已保存到本机，并已复制单行汇总 TSV', 'ok');
    };
  });

  $('#btnFbExportTrialCsv', root).addEventListener('click', async () => {
    const recs = await collectTrialRecords();
    if (!recs.length) { toast('本机还没有已填的试用问卷，先点左侧填写一份', 'warn'); return; }
    download(`教学试用问卷汇总_${new Date().toISOString().slice(0, 10)}.csv`, buildTrialCsv(recs), 'text/csv;charset=utf-8');
    toast('试用问卷汇总 CSV 已导出', 'ok');
  });

  $('#btnFbExportEvidenceMd', root).addEventListener('click', async () => {
    const recs = await collectTrialRecords();
    const md = buildUsageEvidenceMarkdown(getTelemetry(), recs, {
      scriptCount: (state.scripts || []).length,
      subCount: listSubs().length
    });
    download(`本机运行与试用统计报告_${new Date().toISOString().slice(0, 10)}.md`, md, 'text/markdown;charset=utf-8');
    toast('运行与试用统计报告已导出', 'ok');
  });

  // 记住过口令就直接取一次
  const tok = savedToken();
  if (tok && shared && cloudOk) {
    adminToken.value = tok;
    loadFeedback(tok);
  }

  return { unmount() {} };
}
