/**
 * AI 使用声明。
 *
 * 为什么需要这一页：作业场景里「AI 帮了什么、学生自己做了什么」必须看得见。
 * 教育部《中小学生人工智能素养框架（2026年版）》要求「明确人机分工边界，
 * 不把关键判断和最终决策交给人工智能」；学位论文层面已要求主动出具
 * 「人工智能使用声明」，披露工具名称、版本、用途、具体环节、验证过程，
 * 并提供可追溯依据。本页把这些要求做成学生一键能出的材料。
 *
 * 三块内容：
 *   1. AI 边界红黄绿灯——哪个环节 AI 能碰、哪个必须学生自己来
 *   2. 本次作业的 AI 台账——逐条可查，学生能标「用了/改写后用/没用」
 *   3. 声明文本生成——对齐官方字段，可复制可下载，随作业一起交
 *
 * 产品纯净：本页只讲「AI 用在哪、学生做了哪」，不出现任何赛事、评委字样。
 */
import { state, sortedScripts, getScript, getMeta, setMeta } from '../store.js';
import { esc, $, toast, download, copyText, fmtDate, confirmDialog } from '../ui.js';
import { metricsToMarkdown } from '../metrics.js';
import { PLATFORMS, publishLogToMarkdown } from '../publish-log.js';
import {
  AI_BOUNDARY, STAGE_LABEL, boundaryOf,
  list as ledgerList, markAdoption, clearAll,
  contribution, byStage, toolInfo
} from '../ai-ledger.js';

export const TITLE = 'AI 使用声明';
export const SUBTITLE = '记录这次作业里 AI 用在哪、你自己写了什么';

const ADOPT_LABEL = {
  pending: '还没处理',
  adopted: '直接用了',
  partial: '改写后用了',
  rejected: '没用'
};

function scriptChars(s) {
  if (!s || !Array.isArray(s.episodes)) return 0;
  return s.episodes.reduce((n, ep) => n + String((ep && ep.content) || '').length, 0);
}

function boundaryCard(level) {
  const b = AI_BOUNDARY[level];
  const stages = b.stages.map(k => STAGE_LABEL[k] || k).join('、');
  return `
    <div class="card" style="margin-bottom:12px">
      <div class="card-h">
        <div class="card-t">${esc(b.label)}</div>
        <span class="small muted">${esc(b.hint)}</span>
      </div>
      <div class="card-b">
        <div class="small" style="line-height:1.9">${esc(stages)}</div>
      </div>
    </div>`;
}

function buildDeclaration({ script, entries, stat, stages, tool, studentName }) {
  const now = fmtDate(Date.now(), true);
  const title = script ? (script.title || '未命名剧本') : '（未选择剧本）';
  const stageLines = stages.length
    ? stages.map(s => `  · ${s.stage}：${s.calls} 次，AI 输出约 ${s.chars} 字（${s.boundary === 'red' ? '禁止代劳环节' : s.boundary === 'yellow' ? '仅给建议' : '辅助'}）`).join('\n')
    : '  · 本次作业未调用 AI';
  const models = [...new Set(entries.map(e => e.model).filter(Boolean))];
  const prompts = entries.slice(0, 8).map((e, i) =>
    `  ${i + 1}. [${e.stageLabel}] ${e.prompt || '（未记录）'}`).join('\n');
  const adoptCount = { adopted: 0, partial: 0, rejected: 0, pending: 0 };
  for (const e of entries) adoptCount[e.adoption] = (adoptCount[e.adoption] || 0) + 1;

  return `人工智能使用声明

一、作业信息
  作品名称：${title}
  提交日期：${now}
  学生：${studentName || '＿＿＿＿＿'}

二、使用工具
  工具名称：${tool.name} ${tool.version}
  模型：${models.length ? models.join('、') : '未调用'}
  工具网址：${tool.url}
  说明：数据存本机浏览器，AI 调用经本机代理转发，未上传剧本内容。

三、使用环节
${stageLines}

四、主要提示词（摘要，完整记录见工具内台账）
${prompts || '  （无）'}

五、AI 输出的处理方式
  直接采用 ${adoptCount.adopted} 次；改写后采用 ${adoptCount.partial} 次；未采纳 ${adoptCount.rejected} 次；待处理 ${adoptCount.pending} 次。

六、贡献比例
  学生独立完成：${stat.humanPct}%（约 ${stat.humanChars} 字）
  AI 直接生成并写入：${stat.aiPct}%（约 ${stat.aiDirectChars} 字）
  口径：手写 = 正文总字数 − 直接采纳的 AI 输出字数；改写后采纳的部分计入学生独立完成。

七、人工核查与修改
  本人已对 AI 输出的事实、逻辑、人物一致性与台词口吻进行核查并修改；
  标注为「禁止代劳」的环节（写正文、续写正文、人物设定、主题判断）由本人独立完成。

八、过程证据
  可提供：剧本各版本修改记录、分镜表、润色稿、精读批注、AI 调用台账。

九、责任声明
  本人对提交成果的真实性、原创性、引用规范与最终内容负责；
  未将 AI 生成的实质性内容冒充本人独立完成。

学生签名：＿＿＿＿＿　日期：＿＿＿＿＿
`;
}

/**
 * G7 过程材料包（2026-12-17）：把已有能力串成一份可交给老师的 Markdown。
 * 全部取自本机已有数据——声明 / 台账逐条 / 采纳理由 / AI 占比 / 技术指标 / 局限声明。
 * 不新联网、不新存字段、不宣称「全自动证据链」（各环节分段留痕，这里只做可选导出）。
 * 【本产品自设】教育设计，不冒称官方强制格式。
 */
export function buildEvidencePack({ script, entries, stat, stages, tool, studentName, metricsMd, publishRows }) {
  const now = fmtDate(Date.now(), true);
  const title = script ? (script.title || '未命名剧本') : '（未选择剧本）';
  const lines = [
    '# 过程材料包 · 剧作间',
    `作品：${title} ｜ 学生：${studentName || '＿＿＿＿＿'} ｜ 导出：${now}`,
    '',
    '> 本包由学生在本机主动导出，只记录「谁做了什么」，不判定原创性、不代表教师评价。',
    '> 各材料由工具分段留痕，导出是本产品提供的可选汇总，不构成全自动存证。',
    '',
    '## 一、AI 使用声明',
    (buildDeclaration({ script, entries, stat, stages, tool, studentName }) || '').trim(),
    '',
    '## 二、AI 调用台账（逐条，含采纳状态与理由）',
    entries.length
      ? entries.map((e, i) => [
        `${i + 1}. 【${e.stageLabel || e.stage}】${e.model || 'unknown'} · ${fmtDate(e.at, true)} · AI 输出约 ${e.outChars || 0} 字`,
        `   - 用途：${e.prompt || '（未记录）'}`,
        `   - AI 给了什么：${e.output || '（未记录）'}`,
        `   - 我的处理：${ADOPT_LABEL[e.adoption] || '还没处理'}`
      ].join('\n')).join('\n')
      : '（本次未调用 AI，全部由学生独立完成）',
    '',
    '## 三、人机分工汇总',
    `- 学生独立完成：${stat.humanPct}%（约 ${stat.humanChars} 字）`,
    `- AI 直接写入：${stat.aiPct}%（约 ${stat.aiDirectChars} 字）`,
    `- AI 调用：${stat.calls} 次（改写后采用 ${entries.filter(e => e.adoption === 'partial').length} 次）`,
    '',
    '## 四、技术指标（版本快照 + 本机运行时）',
    (metricsMd || '（技术指标报告未生成）').trim(),
    '',
    '## 五、局限声明',
    '- 台账为工具在本机自动记录的摘要，可被学生主动导出，但不做云端存证、不构成第三方鉴定。',
    '- AI 评分/测评/批语仅供参考，不构成最终评价；关键判断由学生与教师完成。',
    '- 粘贴段落仅标记来源待说明，工具不判定是否抄袭。',
    '',
    publishLogToMarkdown(publishRows),
    ''
  ];
  return lines.join('\n');
}

export async function mount(root) {
  let scriptId = state.scripts.length ? sortedScripts()[0].id : '';
  let entries = [];
  let showAll = false;
  let publishRows = [];

  async function refresh() {
    // 发布记录存 meta 表，随备份走；只存用户如实抄录的数字，不联网抓取。
    publishRows = (await getMeta('publishLog:v1')) || [];
    entries = await ledgerList(scriptId);
    // 未绑定剧本的记录也一并显示，避免「明明用了 AI 却看不到」
    const all = await ledgerList('');
    if (!scriptId) entries = all;
    else {
      const orphans = all.filter(e => !e.scriptId);
      entries = [...entries, ...orphans].sort((a, b) => b.at - a.at);
    }
    paint();
  }

  function paint() {
    const script = scriptId ? getScript(scriptId) : null;
    const chars = scriptChars(script);
    const stat = contribution(chars, entries);
    const stages = byStage(entries);
    const tool = toolInfo(entries[0]?.model);
    const shown = showAll ? entries : entries.slice(0, 20);

    root.innerHTML = `
      <div style="max-width:860px">
        <div class="notice info" style="margin-bottom:14px">
          这一页做三件事：<b>AI 边界</b>（哪些环节可以用 AI）、<b>AI 台账</b>（每次调用都有记录）、
          <b>使用声明</b>（交作业时附上）。数据只存在这台电脑里。
        </div>

        <section class="card" style="margin-bottom:14px">
          <div class="card-h"><div class="card-t">AI 边界：哪些环节 AI 能帮，哪些必须你自己来</div></div>
          <div class="card-b">
            ${boundaryCard('red')}
            ${boundaryCard('yellow')}
            ${boundaryCard('green')}
            <div class="small muted" style="margin-top:8px">
              依据：教育部《中小学生人工智能素养框架（2026年版）》要求「明确人机分工边界，
              不把关键判断和最终决策交给人工智能」；学位论文层面要求主动出具人工智能使用声明并提供可追溯依据。
            </div>
          </div>
        </section>

        <section class="card" style="margin-bottom:14px">
          <div class="card-h">
            <div class="card-t">本次作业的 AI 使用情况</div>
            <span class="small muted">${entries.length} 条记录</span>
          </div>
          <div class="card-b">
            <div class="field" style="margin-bottom:12px">
              <label class="field-label">选一份剧本</label>
              <select class="input" id="selScript">
                <option value="">（不限定剧本，显示全部记录）</option>
                ${sortedScripts().map(s =>
                  `<option value="${esc(s.id)}" ${s.id === scriptId ? 'selected' : ''}>${esc(s.title || '未命名')}</option>`).join('')}
              </select>
            </div>

            <div class="row" style="gap:18px;flex-wrap:wrap;margin-bottom:12px">
              <div><div class="small muted">学生独立完成</div><div style="font-size:22px;font-weight:700">${stat.humanPct}%</div><div class="small muted">约 ${stat.humanChars} 字</div></div>
              <div><div class="small muted">AI 直接写入</div><div style="font-size:22px;font-weight:700">${stat.aiPct}%</div><div class="small muted">约 ${stat.aiDirectChars} 字</div></div>
              <div><div class="small muted">AI 调用次数</div><div style="font-size:22px;font-weight:700">${stat.calls}</div><div class="small muted">含改写后采用 ${entries.filter(e => e.adoption === 'partial').length} 次</div></div>
            </div>

            ${stages.length ? `
              <table style="width:100%;border-collapse:collapse;margin-bottom:12px">
                <thead><tr>
                  <th style="text-align:left;padding:6px 8px;border-bottom:1px solid var(--line,#e8e2d9)">环节</th>
                  <th style="text-align:left;padding:6px 8px;border-bottom:1px solid var(--line,#e8e2d9)">边界</th>
                  <th style="text-align:right;padding:6px 8px;border-bottom:1px solid var(--line,#e8e2d9)">次数</th>
                  <th style="text-align:right;padding:6px 8px;border-bottom:1px solid var(--line,#e8e2d9)">AI 输出字数</th>
                </tr></thead>
                <tbody>
                  ${stages.map(s => `
                    <tr>
                      <td style="padding:6px 8px;border-bottom:1px solid var(--line,#e8e2d9)">${esc(s.stage)}</td>
                      <td style="padding:6px 8px;border-bottom:1px solid var(--line,#e8e2d9)" class="small muted">${esc(AI_BOUNDARY[s.boundary]?.label || '')}</td>
                      <td style="padding:6px 8px;border-bottom:1px solid var(--line,#e8e2d9);text-align:right">${s.calls}</td>
                      <td style="padding:6px 8px;border-bottom:1px solid var(--line,#e8e2d9);text-align:right">${s.chars}</td>
                    </tr>`).join('')}
                </tbody>
              </table>` : '<div class="small muted" style="margin-bottom:12px">还没有 AI 调用记录。</div>'}

            ${shown.length ? `
              <div class="small muted" style="margin-bottom:6px">逐条记录（AI 输出的处理方式由你标注，声明里会如实写）</div>
              ${shown.map(e => `
                <div style="border:1px solid var(--line,#e8e2d9);border-radius:9px;padding:9px 11px;margin-bottom:8px">
                  <div class="row" style="gap:8px;align-items:center;flex-wrap:wrap">
                    <b class="small">${esc(e.stageLabel)}</b>
                    <span class="small muted">${esc(fmtDate(e.at, true))} · ${esc(e.model)} · ${e.outChars} 字</span>
                    <span class="grow"></span>
                    <select class="input" data-adopt="${esc(e.id)}" style="width:auto;padding:3px 8px;font-size:12px">
                      ${Object.entries(ADOPT_LABEL).map(([k, v]) =>
                        `<option value="${k}" ${e.adoption === k ? 'selected' : ''}>${v}</option>`).join('')}
                    </select>
                  </div>
                  <div class="small muted" style="margin-top:6px">提示词：${esc(e.prompt || '（未记录）')}</div>
                  <div class="small" style="margin-top:4px">AI 输出：${esc(e.output || '（未记录）')}</div>
                </div>`).join('')}
              ${entries.length > 20 ? `<button class="btn btn-sm" id="btnMore">${showAll ? '收起' : `展开全部 ${entries.length} 条`}</button>` : ''}
            ` : ''}
          </div>
        </section>

        <section class="card" style="margin-bottom:14px">
          <div class="card-h">
            <div class="card-t">作品发布记录（选填）</div>
            <span class="small muted">${publishRows.length} 条</span>
          </div>
          <div class="card-b">
            <div class="notice info" style="margin-bottom:10px">
              作品发到公开平台后，把链接和后台数据<b>如实抄进来</b>。工具不联网抓取、不生成、不估算数字；
              截图原件自己留好，这里只记文件名。导出材料包时会自动带上这一节。
            </div>
            <div class="row" style="gap:8px;flex-wrap:wrap;margin-bottom:8px">
              <select class="input" id="pubPlatform" style="width:auto">
                ${PLATFORMS.map(p => `<option value="${esc(p)}">${esc(p)}</option>`).join('')}
              </select>
              <input class="input" id="pubUrl" placeholder="作品完整链接 https://…" style="flex:1;min-width:220px">
              <input class="input" id="pubDate" type="date" style="width:auto" title="发表时间">
            </div>
            <div class="row" style="gap:8px;flex-wrap:wrap;margin-bottom:8px">
              <input class="input" id="pubViews" type="number" min="0" placeholder="浏览 / 播放" style="width:118px">
              <input class="input" id="pubLikes" type="number" min="0" placeholder="点赞" style="width:92px">
              <input class="input" id="pubComments" type="number" min="0" placeholder="评论" style="width:92px">
              <input class="input" id="pubShares" type="number" min="0" placeholder="转发 / 分享" style="width:118px">
              <input class="input" id="pubShot" placeholder="截图文件名" style="width:150px">
            </div>
            <div class="row" style="gap:8px;flex-wrap:wrap">
              <input class="input" id="pubNote" placeholder="备注（选填）" style="flex:1;min-width:200px">
              <button class="btn btn-sm btn-primary" id="btnPubAdd">添加记录</button>
            </div>
            ${publishRows.length ? `
              <div style="margin-top:10px">
                ${publishRows.map((r, i) => `
                  <div style="border:1px solid var(--line,#e8e2d9);border-radius:9px;padding:8px 10px;margin-bottom:7px">
                    <div class="row" style="gap:8px;flex-wrap:wrap;align-items:center">
                      <b class="small">${esc(r.platform || '其他')}</b>
                      <span class="small muted">${esc(r.publishedAt || '未填发表日')}</span>
                      <span class="grow"></span>
                      <button class="btn btn-sm btn-danger" data-pub-del="${i}">删除</button>
                    </div>
                    <div class="small" style="margin-top:4px;word-break:break-all">${esc(r.url || '')}</div>
                    <div class="small muted" style="margin-top:3px">
                      浏览 ${esc(String(r.views ?? '—'))} · 赞 ${esc(String(r.likes ?? '—'))}
                      · 评论 ${esc(String(r.comments ?? '—'))} · 转发 ${esc(String(r.shares ?? '—'))}
                      · 截图 ${esc(r.shotFile || '—')}
                    </div>
                  </div>`).join('')}
              </div>` : '<div class="small muted" style="margin-top:8px">还没有发布记录。</div>'}
          </div>
        </section>

        <section class="card">
          <div class="card-h"><div class="card-t">使用声明（随作业一起交）</div></div>
          <div class="card-b">
            <div class="field" style="margin-bottom:10px">
              <label class="field-label">学生姓名（可留空，打印后手写）</label>
              <input class="input" id="inpName" placeholder="姓名">
            </div>
            <div class="row" style="gap:8px;margin-bottom:10px;flex-wrap:wrap">
              <button class="btn btn-primary" id="btnGen">生成声明</button>
              <button class="btn" id="btnCopy">复制</button>
              <button class="btn" id="btnDl">下载 .txt</button>
              <button class="btn" id="btnPack">导出过程材料包</button>
              <span class="grow"></span>
              <button class="btn btn-danger" id="btnClear">清空台账</button>
            </div>
            <div class="small muted" style="margin:-4px 0 12px" id="packHint">
              过程材料包 = 声明 + 台账逐条（含你的采纳理由）+ 人机分工 + 技术指标 + 局限声明 + 作品发布记录，一次导出交给老师；全部在本机生成，不联网。
            </div>
            <textarea class="textarea mono" id="taDecl" rows="18" readonly
              style="font-size:12px;line-height:1.7;white-space:pre-wrap"></textarea>
          </div>
        </section>
      </div>`;

    const sel = $('#selScript', root);
    if (sel) sel.addEventListener('change', () => { scriptId = sel.value; refresh(); });

    const more = $('#btnMore', root);
    if (more) more.addEventListener('click', () => { showAll = !showAll; paint(); });

    /* 发布记录：只存用户从平台后台如实抄来的数字，工具不联网、不生成、不估算 */
    const pubAdd = $('#btnPubAdd', root);
    if (pubAdd) pubAdd.addEventListener('click', async () => {
      const url = ($('#pubUrl', root) || {}).value.trim();
      if (!url) { toast('先填作品链接', 'warn'); return; }
      if (!/^https?:\/\//i.test(url)) { toast('链接要以 http:// 或 https:// 开头', 'warn'); return; }
      const row = {
        id: `pub-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        platform: $('#pubPlatform', root).value,
        url,
        publishedAt: $('#pubDate', root).value,
        views: $('#pubViews', root).value,
        likes: $('#pubLikes', root).value,
        comments: $('#pubComments', root).value,
        shares: $('#pubShares', root).value,
        shotFile: $('#pubShot', root).value.trim(),
        note: $('#pubNote', root).value.trim(),
        capturedAt: fmtDate(Date.now(), true)
      };
      publishRows = [...publishRows, row];
      await setMeta('publishLog:v1', publishRows);
      toast('已记录（数字来自你填写的平台后台）', 'ok');
      paint();
    });

    root.querySelectorAll('[data-pub-del]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const ok = await confirmDialog({
          title: '删除这条发布记录',
          message: '只删这台电脑上的这条记录；已经导出的材料包不受影响。',
          confirmText: '删除', danger: true
        });
        if (!ok) return;
        publishRows = publishRows.filter((_, i) => i !== Number(btn.dataset.pubDel));
        await setMeta('publishLog:v1', publishRows);
        toast('已删除', 'ok');
        paint();
      });
    });

    root.querySelectorAll('[data-adopt]').forEach(selEl => {
      selEl.addEventListener('change', async () => {
        await markAdoption(selEl.dataset.adopt, selEl.value);
        toast('已标记', 'ok');
        refresh();
      });
    });

    const gen = () => {
      const name = ($('#inpName', root) || {}).value || '';
      const s = scriptId ? getScript(scriptId) : null;
      $('#taDecl', root).value = buildDeclaration({
        script: s, entries, stat, stages, tool, studentName: name.trim()
      });
    };

    $('#btnGen', root).addEventListener('click', () => { gen(); toast('声明已生成', 'ok'); });
    $('#btnCopy', root).addEventListener('click', () => {
      const t = $('#taDecl', root).value;
      if (!t) { gen(); }
      copyText($('#taDecl', root).value);
    });
    $('#btnDl', root).addEventListener('click', () => {
      const t = $('#taDecl', root).value || (gen(), $('#taDecl', root).value);
      const s = scriptId ? getScript(scriptId) : null;
      download(`AI使用声明_${(s && s.title) || '未命名'}.txt`, t, 'text/plain;charset=utf-8');
    });
    $('#btnPack', root).addEventListener('click', async () => {
      // 导出即离开 IndexedDB 管理范围，二次确认（内阁复核 20261217-232634）
      const ok = await confirmDialog({
        title: '导出过程材料包',
        message: '会在本机生成一份 Markdown 并下载到你的电脑。下载后这份文件由你自己保管，'
          + '工具无法再修改或撤回；请确认交作业前愿意附上这些内容（含 AI 台账与采纳理由）。',
        confirmText: '导出'
      });
      if (!ok) return;
      const s = scriptId ? getScript(scriptId) : null;
      const name = ($('#inpName', root) || {}).value || '';
      // 技术指标报告在本机算，不请求任何网络（离线也能导出）
      const { buildMetricsReport } = await import('../metrics.js');
      const metricsMd = metricsToMarkdown(buildMetricsReport(state));
      const pack = buildEvidencePack({
        script: s, entries, stat, stages, tool: toolInfo(entries[0]?.model),
        studentName: name.trim(), metricsMd, publishRows
      });
      const stamp = fmtDate(Date.now(), false).replace(/[^\d]/g, '');
      download(`过程材料包_${(s && s.title) || '未命名'}_${stamp}.md`, pack, 'text/markdown;charset=utf-8');
      toast('过程材料包已在本机生成并下载', 'ok');
    });
    $('#btnClear', root).addEventListener('click', async () => {
      const ok = await confirmDialog({
        title: '清空 AI 台账',
        message: '会删掉这台电脑上全部 AI 调用记录，声明里的数据也会归零。删了找不回来。',
        confirmText: '清空', danger: true
      });
      if (!ok) return;
      await clearAll();
      toast('台账已清空', 'ok');
      refresh();
    });

    gen();
  }

  await refresh();
}
