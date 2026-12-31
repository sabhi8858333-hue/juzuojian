/**
 * 评分面板：三处入口（剧本 / 分镜表 / 成片）共用这一个。
 *
 * 为什么是弹窗而不是再开一页：用户是在"看稿子"的现场想知道好坏，
 * 跳走再回来就断了。弹窗里能换赛道、能改、能拿走建议，关掉还在原地。
 */
import { state, getMeta, setMeta, cleanKey } from './store.js';
import { esc, $, toast, openModal, copyText } from './ui.js';
import { record as ledgerRecord } from './ai-ledger.js';
import { aiConfigured, aiStatus, chat } from './ai.js';
import {
  DIMENSIONS, TRACKS, trackById, gradeOf,
  scoreScriptLocal, scoreShotsLocal, scoreFilmLocal,
  buildJudgePrompt, parseJudge, blend, buildVisionPrompt, parseVision, applyVision,
  reportText, fixBrief, patchLabel, gapToFull, diffReports, explainDrop
} from './scoring.js';
import { navigate } from './router.js';
import { classifyThrown, shortLabel } from './upstream-error.js';

const KIND_LABEL = { script: '剧本', shots: '镜头脚本', film: '成片' };
const SAVE_KEY = 'scoreReports';
const MAX_SAVED = 50;
// 每次评分自动留一份"上次的成绩"，用来解释"这次为什么涨/跌"
const LAST_KEY = 'scoreLastByTitle';
const TO100_ROUNDS = 5;

const TARGETS = [
  { v: 0, label: '不指定时长' },
  { v: 30, label: '30 秒' },
  { v: 60, label: '60 秒' },
  { v: 180, label: '3 分钟' },
  { v: 300, label: '5 分钟' },
  { v: 600, label: '10 分钟' },
  { v: 900, label: '15 分钟' }
];

/**
 * 打开评分面板。
 * @param {object} opts
 * @param {'script'|'shots'|'film'} opts.kind
 * @param {string} [opts.title] 作品名
 * @param {string} [opts.text] 剧本正文（script 用）
 * @param {Array} [opts.shots] 镜头数组（shots/film 用）
 * @param {object} [opts.project] 成片项目（film 用）
 * @param {boolean} [opts.voice] 成片是否开了配音
 * @param {boolean} [opts.music] 成片是否开了配乐
 * @param {number} [opts.targetSeconds] 目标时长
 */
export function openScorePanel(opts) {
  const kind = opts.kind || 'script';
  const isScript = kind === 'script';
  let trackId = opts.trackId || 'film';
  let targetSeconds = Number(opts.targetSeconds) || 0;
  let text = String(opts.text || '');
  let lastReport = null;
  // 已经点过「改掉这一条」的改法。重评一次报告会重建，靠这个集合记住哪些已经落地了
  const applied = new Set();
  // 这次跟上次比的涨跌，以及"掉分掉在哪"的具体原因（都在 render 里画）
  let viewDiff = null;
  let viewWhy = [];
  // 改到 100 的循环用：手动叫停
  let stopTo100 = false;

  const patchKey = p => p ? [p.op, p.no || '', p.field || '', String(p.find || p.value || '').slice(0, 24)].join('|') : '';
  const applyCountText = report => {
    // 这一页不能落地改法时，别写"N 条可以直接改"——用户会去找按钮
    if (typeof opts.onApply !== 'function') return '';
    const list = (report.issues || []).filter(x => x.patch);
    if (!list.length) return '';
    const done = list.filter(x => applied.has(patchKey(x.patch))).length;
    return done
      ? `<span class="score-apply-hint">已改 ${done}/${list.length}</span>`
      : `<span class="score-apply-hint">${list.length} 条可以直接改</span>`;
  };
  /** 全改按钮：致命/重要/次要一起改，用户要的就是"别再让我一条条点" */
  const applyAllButton = report => {
    if (typeof opts.onApply !== 'function') return '';
    const left = (report.issues || []).filter(x => x.patch && !applied.has(patchKey(x.patch)));
    if (!left.length) return '';
    const parts = left.reduce((a, x) => { a[x.it ? x.it.level : x.level] = (a[x.it ? x.it.level : x.level] || 0) + 1; return a; }, {});
    const tip = Object.keys(parts).map(k => ({ fatal: '致命', major: '重要', minor: '次要' }[k] + ' ' + parts[k])).join(' / ');
    return `<button class="btn btn-sm btn-primary" data-apply-all title="致命、重要、次要全部按顺序改；越界的会被跳过。${tip ? '本条含：' + tip : ''}">一键全改（${left.length} 条）</button>`;
  };

  // 全改之后留一个撤销口子：一次改七八处，总得能退回去
  let undoBatch = null;

  /* ---------- 上次的成绩 ----------
   *
   * 用户的问题是"为什么润色过反而更低"。要回答它，得先能比：
   * 同一个标题只要评过一次，就把总分、七维、可量化的指标都记下来。
   * 存在 meta 里而不是内存里，因为用户往往是"关掉面板→去润色页→再回来评"。
   */
  const briefOf = report => ({
    at: Date.now(),
    kind,
    // 赛道也要记：换了赛道权重就变，同一份稿子分必然不同，不能拿去当"涨跌"
    track: trackId,
    title: String(opts.title || '未命名'),
    total: Number(report.total) || 0,
    source: report.source || '',
    dims: Object.fromEntries(DIMENSIONS.map(d => [d.id, { score: (report.dims[d.id] || {}).score ?? null }])),
    metrics: report.metrics || null,
    issues: (report.issues || []).length
  });

  async function findPrevBrief() {
    let all = null;
    try { all = await getMeta(LAST_KEY); } catch { return null; }
    if (!all || typeof all !== 'object') return null;
    const exact = all[kind + '|' + String(opts.title || '未命名')];
    if (exact) return exact;
    // 标题常常会变（"老陈的表" → "老陈的表 · 润色稿"），名称互相包含也算同一份
    const t = String(opts.title || '').trim();
    if (!t) return null;
    const near = Object.values(all)
      .filter(x => x && x.kind === kind && x.title)
      .filter(x => x.title.includes(t) || t.includes(x.title))
      .sort((a, b) => (b.at || 0) - (a.at || 0))[0];
    return near || null;
  }

  async function rememberBrief(report) {
    try {
      const all = (await getMeta(LAST_KEY)) || {};
      all[kind + '|' + String(opts.title || '未命名')] = briefOf(report);
      // 别让它无限长：按时间留最近 30 份
      const keys = Object.keys(all);
      if (keys.length > 30) {
        keys.sort((a, b) => (all[a].at || 0) - (all[b].at || 0));
        for (const k of keys.slice(0, keys.length - 30)) delete all[k];
      }
      await setMeta(LAST_KEY, all);
    } catch { /* 存不下不影响评分本身 */ }
  }

  const setHint = txt => {
    const el = document.getElementById('scoreHint');
    if (el) el.textContent = txt;
  };

  const modal = openModal({
    title: '给' + (KIND_LABEL[kind] || '作品') + '打分',
    width: 760,
    body: shell(),
    footer: '',
    onMount: (mask, close) => {
      const body = mask.querySelector('.modal-body');
      bind(body, close);
      if (!isScript && !(opts.shots && opts.shots.length)) {
        // 分镜/成片还没有镜头时，直接把话说清楚，别让用户点了才知道
        $('#scoreHint', body).textContent = '这一页还没有镜头，先拆一次分镜再来评。';
      }
    }
  });
  return modal;

  function shell() {
    return `
      <div class="score-wrap">
        <div class="score-meta">
          <span class="score-kind">${esc(KIND_LABEL[kind] || '')}</span>
          <span class="score-name">${esc(opts.title || '未命名')}</span>
          <span class="small muted" id="scoreLen">${isScript ? wordLen(text) : `${(opts.shots || []).length} 个镜头`}</span>
        </div>

        <div class="score-tracks" id="scoreTracks" role="radiogroup" aria-label="赛道">
          ${TRACKS.map(t => `
            <button type="button" class="score-track${t.id === trackId ? ' on' : ''}" data-track="${t.id}" role="radio" aria-checked="${t.id === trackId}">
              <b>${esc(t.name)}</b><span>${esc(t.note)}</span>
            </button>`).join('')}
        </div>

        <div class="score-tools">
          ${isScript ? `
            <select class="select" id="scorePick" aria-label="从剧本库载入">
              <option value="">从剧本库载入…</option>
              ${scriptOptions()}
            </select>` : ''}
          <select class="select" id="scoreTarget" aria-label="目标时长">
            ${TARGETS.map(t => `<option value="${t.v}"${t.v === targetSeconds ? ' selected' : ''}>${t.label}</option>`).join('')}
          </select>
          ${kind === 'film' ? `
            <label class="score-check">
              <input type="checkbox" id="scoreVision" checked>
              抽 4 帧看画面
            </label>` : ''}
        </div>

        ${isScript ? `<textarea class="textarea score-text" id="scoreText" rows="7" spellcheck="false"
             placeholder="把剧本贴进来，或者从上面的剧本库选一份">${esc(text)}</textarea>` : ''}

        <div class="score-run">
          <button class="btn btn-primary" id="scoreRun">开始评分</button>
          <span class="small muted" id="scoreHint">${hintText()}</span>
        </div>

        <div id="scoreResult" class="score-result"></div>
      </div>`;
  }

  function hintText() {
    if (!aiConfigured()) return '没配 Key：只跑离线规则分（可量化的部分），配上 Key 会多一位 AI 评委。';
    if (aiStatus().key !== 'ready') return '当前是离线/异常状态：先跑规则分。';
    return 'AI 评委 + 规则引擎双轨打分，约 20–40 秒。';
  }

  function scriptOptions() {
    const opts2 = [];
    for (const s of state.scripts || []) {
      for (const ep of s.episodes || []) {
        if (!ep.content || !ep.content.trim()) continue;
        opts2.push(`<option value="${esc(s.id)}|${esc(ep.id)}">${esc(s.title)} · ${esc(ep.title || '正文')}（${wordLen(ep.content)} 字）</option>`);
      }
    }
    return opts2.join('') || '<option value="" disabled>剧本库还是空的</option>';
  }

  function bind(body, close) {
    body.addEventListener('click', e => {
      const chip = e.target.closest('.score-track');
      if (chip) {
        trackId = chip.dataset.track;
        body.querySelectorAll('.score-track').forEach(c => {
          const on = c.dataset.track === trackId;
          c.classList.toggle('on', on);
          c.setAttribute('aria-checked', String(on));
        });
        // 换了赛道，上一份报告就不作数了——直接清空，别让人拿着旧分数去投
        if (lastReport) {
          lastReport = null;
          const out = $('#scoreResult', body);
          if (out) out.innerHTML = '';
          const btn = $('#scoreRun', body);
          if (btn) btn.textContent = '开始评分';
          $('#scoreHint', body).textContent = '赛道换了，重新打一次才是新标准（同一份稿子换赛道，权重不一样）。';
        }
        return;
      }
    });

    const pick = $('#scorePick', body);
    if (pick) {
      pick.addEventListener('change', () => {
        const [sid, eid] = String(pick.value || '').split('|');
        const s = (state.scripts || []).find(x => x.id === sid);
        const ep = s && (s.episodes || []).find(x => x.id === eid);
        if (!ep) return;
        text = ep.content || '';
        const ta = $('#scoreText', body);
        if (ta) ta.value = text;
        $('#scoreLen', body).textContent = wordLen(text);
        toast('已载入：' + (ep.title || '正文'), 'ok');
      });
    }

    const ta = $('#scoreText', body);
    if (ta) {
      ta.addEventListener('input', () => {
        text = ta.value;
        $('#scoreLen', body).textContent = wordLen(text);
      });
    }

    $('#scoreTarget', body).addEventListener('change', e => {
      targetSeconds = Number(e.target.value) || 0;
    });

    $('#scoreRun', body).addEventListener('click', () => run(body, close));
  }

  /**
   * 跑一次完整评分：规则分 → AI 评委 → 抽帧。
   *
   * 拆出来是因为「一步步改到 100 分」要连着跑好几轮，每轮都得重新算一遍。
   * 这里只负责算和报进度，按钮状态由调用方管。
   */
  async function scoreOnce(body, { round = 0 } = {}) {
    const out = $('#scoreResult', body);
    const hint = $('#scoreHint', body);

    // 第一步：本地规则分，先出来，用户不用干等 AI
    const local = isScript
      ? scoreScriptLocal({ text, trackId, targetSeconds, wps: Number(state.settings.wordsPerSecond) || 4.5 })
      : kind === 'shots'
        ? scoreShotsLocal({ shots: opts.shots || [], trackId, targetSeconds })
        : scoreFilmLocal({ project: opts.project || {}, trackId, voice: opts.voice, music: opts.music });

    let report = blend({ local, ai: null, trackId });
    report.kind = kind;
    report.track = trackId;
    report.title = opts.title || '';
    render(out, report, { busy: true });

    // 上次的成绩：既要给评委当"这是第几轮改稿"的上下文，也要给用户一个涨跌解释
    const prevRaw = await findPrevBrief();
    // 换了赛道就不比：权重都不一样，拿两条赛道的分数当涨跌是骗人
    const prev = prevRaw && (!prevRaw.track || prevRaw.track === trackId) ? prevRaw : null;

    // 第二步：AI 评委
    let aiNote = '';
    let ai = null;
    if (aiConfigured() && aiStatus().key === 'ready') {
      hint.textContent = round > 1 ? `第 ${round} 轮：评委正在看改过的稿子……` : 'AI 评委正在逐项看……';
      try {
        const prompt = buildJudgePrompt({
          kind, trackId, text, shots: opts.shots, targetSeconds, local, round, previous: prev
        });
        const raw = await chat({
          system: '你是严格的短片初评委，只输出 JSON。',
          user: prompt,
          // 评委中立：不感知当前编剧技能（skill:false）——否则"按技能写→按技能标准打分"循环偏分
          skill: false,
          // 温度 0：同一份稿子评两次必须尽量同一个分。
          // 之前是 0.3，同一稿两次能差 6 分——用户会把这个噪声当成"润色改坏了"
          temperature: 0,
          maxTokens: 2400,
          timeout: 120000
        });
        ai = parseJudge(raw, kind);
        if (!ai) aiNote = '评委回了格式不对的内容，这次只算规则分。';
      } catch (e) {
        aiNote = '评委没回（' + shortErr(e) + '），这次只算规则分。';
      }
    } else {
      aiNote = '没配 Key，这次只算规则分。';
    }

    if (ai) {
      report = blend({ local, ai, trackId });
      report.kind = kind;
      report.track = trackId;
      report.title = opts.title || '';
    }
    // 正文超过 6000 字时提示词会截断，AI 只看得到前半段。
    // 不说清楚，用户会以为"后半段写得很好却给低分"是评委眼瞎
    if (isScript && String(text).length > 6000) {
      aiNote = (aiNote ? aiNote + ' ' : '') + `正文 ${String(text).length} 字，评委只读了前 6000 字，后半段的分可能不准。`;
    }
    report.aiNote = aiNote;

    // 第三步：成片抽帧看画面
    if (kind === 'film' && $('#scoreVision', body) && $('#scoreVision', body).checked) {
      hint.textContent = '抽几帧给视觉模型看看画面……';
      const frames = await framesOf(opts.project || {}, 4);
      if (!frames.length) {
        report.visionNote = '没有可用的画面（还没出定帧图），画面分按数据估。';
      } else {
        try {
          const vision = await visionScore(frames, opts.title || '');
          if (vision) {
            report = applyVision(report, vision, trackId);
            report.visionNote = '看了 ' + frames.length + ' 帧。';
          } else {
            report.visionNote = '视觉模型没回可用的结果，画面分按数据估。';
          }
        } catch (e) {
          report.visionNote = '视觉评分失败（' + shortErr(e) + '），画面分按数据估。';
        }
      }
    }

    // 第四步：跟上次比一比，掉分要能说出掉在哪
    const cur = briefOf(report);
    viewDiff = prev && (prev.at || 0) <= cur.at ? diffReports(prev, cur, trackId) : null;
    viewWhy = viewDiff && viewDiff.delta < 0 ? explainDrop(prev, cur) : [];
    report.diff = viewDiff;
    return report;
  }

  async function run(body, close) {
    const btn = $('#scoreRun', body);
    const out = $('#scoreResult', body);
    const hint = $('#scoreHint', body);
    if (isScript && !String(text).trim()) { toast('先把剧本贴进来', 'warn'); return; }

    btn.disabled = true;
    btn.innerHTML = '<span class="spinner dark"></span> 正在看';
    out.innerHTML = `<div class="score-loading">规则引擎先看一遍……</div>`;

    try {
      const report = await scoreOnce(body, { round: 0 });
      lastReport = report;
      await rememberBrief(report);
      render(out, report, { busy: false });
      hint.textContent = report.source === 'local' ? '只有规则分：' + (report.aiNote || '') : 'AI 评委 + 规则引擎。';
    } catch (e) {
      out.innerHTML = `<div class="notice">评分没跑完：${esc(e.message || e)}</div>`;
    } finally {
      btn.disabled = false;
      btn.textContent = '重新评分';
    }
  }

  /** 跟上次比：涨了多少、掉在哪一维、掉的这几维具体是什么变了 */
  function diffBlock() {
    const d = viewDiff;
    if (!d) return '';
    const tone = d.delta > 0 ? 'up' : d.delta < 0 ? 'down' : 'flat';
    const head = d.delta === 0 ? '跟上次同分' : `跟上次比：${d.before} → ${d.after}`;
    const moved = d.rows.filter(r => r.tone !== 'flat')
      .map(r => `${r.name} ${r.delta > 0 ? '+' : ''}${r.delta}`).join(' · ');
    const noise = d.noise
      ? '变化在评分波动范围内（±4 分），不算进步也不算退步'
      : '';
    return `<div class="score-diff" data-tone="${tone}">
      <div class="score-diff-h"><span>${esc(head)}</span><b>${d.delta > 0 ? '+' : ''}${d.delta}</b></div>
      ${moved ? `<div class="score-diff-moved">${esc(moved)}</div>` : ''}
      ${noise ? `<div class="small muted">${esc(noise)}</div>` : ''}
      ${viewWhy.length ? `<ul class="score-diff-why">${viewWhy.map(w => `<li>${esc(w)}</li>`).join('')}</ul>` : ''}
    </div>`;
  }

  /** 距离满分：差几分、先补哪一维最划算 */
  function gapBlock(report) {
    const gap = gapToFull(report, trackId);
    if (gap.perfect) {
      return `<div class="score-gap" data-perfect="1">
        <div class="score-gap-main"><b>100 分 · 挑不出该改的地方</b>
        <span class="small muted">七个维度全部满分，可以存档投出去了。</span></div>
      </div>`;
    }
    const top = gap.rows.filter(r => r.gap > 0).slice(0, 3);
    return `<div class="score-gap">
      <div class="score-gap-main">
        <b>距离 100 分还差 ${gap.gap} 分</b>
        <span class="small muted">${gap.next ? `先补「${esc(gap.next.name)}」，补满能涨 ${gap.next.gain.toFixed(1)} 分` : ''}</span>
      </div>
      <div class="score-gap-chips">
        ${top.map(r => `<span class="score-gap-chip">${esc(r.name)} <b>-${r.gap}</b><i>+${r.gain.toFixed(1)}</i></span>`).join('')}
      </div>
      ${typeof opts.onApply === 'function'
        ? '<button class="btn btn-sm btn-primary" data-to100>一步步改到 100 分</button>'
        : ''}
    </div>`;
  }

  /** 采纳理由门禁：学生写下"为什么采纳"才放行，取消返回 null。
   *  最小 8 字——低门槛，但要学生真的说一句自己的判断，而非点一下就过。 */
  function askReason({ title, what, confirmText = '写下理由并采纳' }) {
    return new Promise(resolve => {
      const m = openModal({
        title: title || '为什么采纳这一条？',
        width: 500,
        body: `<div class="notice" style="margin-bottom:10px">AI 只给建议，<b>改不改、为什么改由你定</b>。写一句你自己的理由，这一步会记进过程台账。</div>
          <div class="small muted" style="margin-bottom:8px">${esc(what || '')}</div>
          <textarea id="scoreReason" rows="3" style="width:100%" placeholder="例：这条我说的是她转身那一下的犹豫，原稿写太满了，收一收更符合人物。"></textarea>
          <div class="small muted" id="scoreReasonTip" style="margin-top:6px">至少 8 字。</div>`,
        footer: `<button class="btn" data-close>取消</button><button class="btn btn-primary" data-ok>${esc(confirmText)}</button>`,
        onMount(mask, close) {
          const ta = mask.querySelector('#scoreReason');
          const tip = mask.querySelector('#scoreReasonTip');
          mask.querySelector('[data-ok]').addEventListener('click', () => {
            const val = String(ta.value || '').trim();
            if (val.length < 8) {
              tip.textContent = `再写具体些（已写 ${val.length} 字，至少 8 字）。`;
              tip.style.color = 'var(--danger)';
              ta.focus();
              return;
            }
            close();
            resolve(val);
          });
        }
      });
      const mask = m.el;
      mask.addEventListener('click', e => {
        if (e.target === mask || e.target.closest('[data-close]')) resolve(null);
      });
    });
  }

  function render(out, report, { busy } = {}) {
    const g = gradeOf(report.total);
    out.innerHTML = `
      <div class="score-head">
        <div class="score-total" data-tone="${g.tone}">
          <b>${report.total}</b><span>${esc(g.letter)}</span>
        </div>
        <div class="score-verdict">
          <div class="score-grade">${esc(g.label)}</div>
          <div class="small muted">${esc(trackById(report.track).name)} · ${report.source === 'local' ? '规则分' : 'AI + 规则'}</div>
          ${report.summary ? `<div class="score-summary">${esc(report.summary)}</div>` : ''}
        </div>
      </div>

      ${diffBlock()}
      ${gapBlock(report)}

      <div class="score-dims">
        ${DIMENSIONS.map(d => {
          const v = report.dims[d.id] || {};
          const s = Number(v.score) || 0;
          return `<div class="score-dim" data-id="${d.id}">
            <div class="score-dim-h"><span>${esc(d.name)}</span><b>${s}</b></div>
            <div class="score-bar"><i style="width:${Math.max(2, s)}%"></i></div>
            <div class="score-note">${esc(v.note || '')}</div>
          </div>`;
        }).join('')}
      </div>

      ${report.issues && report.issues.length ? `
        <div class="score-issues">
          <div class="score-issues-h">
            <span>要改的地方（按重要性排）</span>
            <span class="score-apply-count">${applyCountText(report)}</span>
            ${applyAllButton(report)}
          </div>
          ${report.issues.map((it, i) => `
            <div class="score-issue" data-level="${esc(it.level)}">
              <span class="score-lv">${it.level === 'fatal' ? '致命' : it.level === 'major' ? '重要' : '次要'}</span>
              <div class="score-issue-b">
                <div class="score-where">${i + 1}. ${esc(it.where || '')}</div>
                <div class="score-why">${esc(it.why || '')}</div>
                <div class="score-fix">改法：${esc(it.fix || '')}</div>
                ${it.patch ? `<div class="score-patch" data-i="${i}">
                  <span class="score-patch-tag">${esc(patchLabel(it.patch))}</span>
                  ${applied.has(patchKey(it.patch))
                    ? '<button class="btn btn-sm" disabled>已应用</button>'
                    : typeof opts.onApply === 'function'
                      ? `<button class="btn btn-sm btn-primary" data-apply="${i}">改掉这一条</button>`
                      : '<span class="small muted">这一页只看分数；要落地去生成页 / 分镜表点同一条</span>'}
                </div>` : ''}
              </div>
            </div>`).join('')}
        </div>
        <div class="score-undo" hidden>
          <span class="small muted" data-undo-text></span>
          <button class="btn btn-sm" data-undo>撤销这次全改</button>
        </div>` : '<div class="notice ok">没挑出硬伤。可以换更严格的赛道再看一眼。</div>'}

      <div class="score-to100" id="scoreTo100" hidden>
        <div class="score-to100-h">
          <b id="s100Title">准备中…</b>
          <button class="btn btn-sm" data-stop100>停下</button>
        </div>
        <ol class="score-to100-log" id="s100Log"></ol>
        <div class="small muted" id="s100Note"></div>
      </div>

      ${report.aiNote ? `<div class="small muted" style="margin-top:8px">${esc(report.aiNote)}</div>` : ''}
      ${report.aiTotal != null && report.localTotal != null && Math.abs(report.aiTotal - report.localTotal) >= 15
        ? `<div class="small muted">AI 评委 ${report.aiTotal} 分，规则引擎 ${report.localTotal} 分——两边差得比较多。上面每条理由都带了证据，按证据判断，别只看数字。</div>`
        : ''}
      ${report.visionNote ? `<div class="small muted">${esc(report.visionNote)}</div>` : ''}

      <div class="score-actions">
        <button class="btn btn-sm" data-act="copy">复制报告</button>
        ${kind === 'script' ? '<button class="btn btn-sm" data-act="fix">拿去润色</button>' : ''}
        <button class="btn btn-sm" data-act="save">存档</button>
        ${busy ? '<span class="small muted">评委还在看……</span>' : ''}
      </div>
      <div class="small muted score-history" id="scoreHistory"></div>`;

    out.querySelector('[data-act="copy"]').addEventListener('click', () => {
      copyText(reportText(report, { title: opts.title, kind }));
    });
    const fixBtn = out.querySelector('[data-act="fix"]');
    if (fixBtn) fixBtn.addEventListener('click', () => {
      const brief = fixBrief(report);
      if (!brief) { toast('这份没挑出问题，不用改', 'info'); return; }
      sessionStorage.setItem('studio:polishSeed', JSON.stringify({
        title: (opts.title || '剧本') + ' · 按评分意见改',
        text
      }));
      sessionStorage.setItem('studio:polishBrief', brief);
      modal.close();
      navigate('write/polish');
      toast('剧本带过去了，改法也记下了', 'ok');
    });
    out.querySelector('[data-act="save"]').addEventListener('click', () => save(report, out));

    // 逐条应用（教育化改造 G3）：AI 给建议，学生写下"我为什么采纳"才落地。
    // 依据：中国教育报"先独立、再协同、后验证"——任务后要说明哪些建议被采纳及理由；
    // SAGE 六步法 Refine——每条 accept/modify/reject 都要对着依据记录理由。
    out.querySelectorAll('[data-apply]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const it = (report.issues || [])[Number(btn.dataset.apply)];
        if (!it || !it.patch) return;
        if (typeof opts.onApply !== 'function') {
          toast('这一页不能直接改，去对应的编辑页再评一次', 'warn');
          return;
        }
        // 理由必填：不写理由不能改——这是学生自己的判断，不是 AI 替你改
        const reason = await askReason({
          title: '为什么采纳这一条？',
          what: `${it.where || ''}：` + (it.fix || patchLabel(it.patch)),
          confirmText: '写下理由并采纳'
        });
        if (reason === null) return; // 取消
        const okBtn = btn;
        okBtn.disabled = true;
        okBtn.textContent = '正在改…';
        try {
          const r = await opts.onApply(it.patch, it);
          if (r && r.ok === false) throw new Error(r.msg || '没改成');
          applied.add(patchKey(it.patch));
          // 留痕：采纳理由写进台账（score 环节，黄灯，只记摘要）
          try {
            await ledgerRecord({
              stage: 'score', model: 'local',
              prompt: `采纳理由：${reason}`,
              output: `${it.where || ''} → ${it.fix || ''}`,
              outChars: reason.length
            });
          } catch { /* 台账写不进去不影响采纳 */ }
          okBtn.textContent = '已应用';
          okBtn.classList.remove('btn-primary');
          const box = out.querySelector('.score-apply-count');
          if (box) box.innerHTML = applyCountText(report);
          const hintEl = document.getElementById('scoreHint');
          if (hintEl) hintEl.textContent = '已按你的判断改掉。想确认有没有变好，再点一次「重新评分」。';
          toast((r && r.msg) || '已改到稿子里并保存', 'ok');
        } catch (e) {
          okBtn.disabled = false;
          okBtn.textContent = '改掉这一条';
          toast('没改成：' + ((e && e.message) || e), 'err');
        }
      });
    });

    // 「一键全改」：致命、重要、次要全部按顺序落地。
    // 顺序很重要——后面的改法可能是照着前面改完的稿子写的；
    // 单条失败不中断，最后把没成的列出来，别让用户以为全成了。
    const allBtn = out.querySelector('[data-apply-all]');
    if (allBtn) allBtn.addEventListener('click', async () => {
      if (typeof opts.onApply !== 'function') {
        toast('这一页不能直接改，去对应的编辑页再评一次', 'warn');
        return;
      }
      // 同一镜的同一字段只改一次：AI 和规则同时盯上一镜时，后一条会覆盖前一条
      const seenPatch = new Set();
      const todo = (report.issues || [])
        .map((it, i) => ({ it, i }))
        .filter(x => {
          const p = x.it.patch;
          if (!p || applied.has(patchKey(p))) return false;
          const key = [p.op, p.no || p.name || '', p.field || '', p.find || ''].join('|');
          if (seenPatch.has(key)) return false;
          seenPatch.add(key);
          return true;
        });
      if (!todo.length) { toast('没有待改的条目', 'info'); return; }

      // G3 批量门禁：先写一句整体理由，说明为什么这批建议都采纳
      const batchReason = await askReason({
        title: '批量采纳前：说说你的判断',
        what: `即将采纳 ${todo.length} 条建议。逐条改虽然慢，但每一条都能写理由；批量采纳请说明你为什么认可这一批。`,
        confirmText: '写下理由并批量采纳'
      });
      if (batchReason === null) return;

      allBtn.disabled = true;
      const snap = typeof opts.snapshot === 'function' ? opts.snapshot() : null;
      let ok = 0;
      const failed = [];
      for (let k = 0; k < todo.length; k++) {
        allBtn.textContent = `正在改 ${k + 1}/${todo.length}…`;
        const it = todo[k].it;
        try {
          const r = await opts.onApply(it.patch, it);
          if (r && r.ok === false) throw new Error(r.msg || '没改成');
          applied.add(patchKey(it.patch));
          ok++;
          const one = out.querySelector(`[data-apply="${todo[k].i}"]`);
          if (one) { one.textContent = '已应用'; one.disabled = true; one.classList.remove('btn-primary'); }
        } catch (e) {
          failed.push({ where: it.where || '', msg: (e && e.message) || '' });
          const one = out.querySelector(`[data-apply="${todo[k].i}"]`);
          if (one) { one.disabled = false; one.textContent = '重试'; }
        }
      }

      allBtn.disabled = false;
      allBtn.textContent = failed.length ? `重试没成的 ${failed.length} 条` : '已全部改掉';
      if (!failed.length) allBtn.classList.remove('btn-primary');
      const box = out.querySelector('.score-apply-count');
      if (box) box.innerHTML = applyCountText(report);
      setHint(`已按建议改掉 ${ok} 条${failed.length ? `，${failed.length} 条没成` : ''}。想确认有没有变好，再点一次「重新评分」。`);

      if (snap !== null && ok) {
        undoBatch = { snap, ok };
        showUndo(out);
      }
      // 批量采纳理由入台账
      if (ok) {
        try {
          await ledgerRecord({
            stage: 'score', model: 'local',
            prompt: `批量采纳 ${todo.length} 条评分建议`,
            output: `采纳理由：${batchReason}`,
            outChars: batchReason.length
          });
        } catch { /* 台账失败不影响已完成的改动 */ }
      }
      if (failed.length) {
        toast(`${ok} 条已改，${failed.length} 条没成：` + failed.slice(0, 2).map(f => f.msg).filter(Boolean).join('；'), 'warn');
      } else {
        toast(`已全部改掉（${ok} 条）`, 'ok');
      }
    });

    const to100 = out.querySelector('[data-to100]');
    if (to100) to100.addEventListener('click', () => runTo100(out, to100));
    const stop100 = out.querySelector('[data-stop100]');
    if (stop100) stop100.addEventListener('click', () => {
      stopTo100 = true;
      stop100.disabled = true;
      stop100.textContent = '正在停…';
    });

    showUndo(out);
    showHistory(out);
  }

  /**
   * 一步步改到 100 分。
   *
   * 一轮 = 评一次分 → 把这一轮所有能落地的改法按顺序改掉 → 下一轮重新评。
   * 三种停下来都要如实说，不能假装"改完了"：
   *   1. 到 100 了
   *   2. 没有可执行的改法了（评委只给了文字建议）
   *   3. 连着两轮分数没涨（改法在互相抵消，再跑就是烧 API）
   */
  /**
   * 同一镜的同一个字段只改一次。
   *
   * AI 评委和本地规则经常同时盯上同一镜：AI 说"压到 6 秒"，规则说"压到 8 秒"，
   * 两条都执行就变成 8 秒——后一条把前一条覆盖了，可能还是超长。
   * AI 的意见排在前面，所以先到先得。
   */
  function dedupePatches(list) {
    const seen = new Set();
    const out = [];
    for (const it of list) {
      const p = it && it.patch;
      if (!p) continue;
      const key = [p.op, p.no || p.name || '', p.field || '', p.find || ''].join('|');
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(it);
    }
    return out;
  }

  async function runTo100(out, btn) {
    if (!lastReport) { toast('先评一次分', 'warn'); return; }
    if (typeof opts.onApply !== 'function') { toast('这一页不能直接改，去对应的编辑页再试', 'warn'); return; }

    // G3 批量门禁：连着改多轮也要先说清理由，不能无人值守地自动改稿
    const to100Reason = await askReason({
      title: '自动改到 100 分前：说说你的判断',
      what: '这会连着好几轮自动采纳评分建议。请说明你为什么信任这批建议、打算怎么核验改完的稿子。理由会记进过程台账。',
      confirmText: '写下理由并开始'
    });
    if (to100Reason === null) return;
    try {
      await ledgerRecord({
        stage: 'score', model: 'local',
        prompt: '启动"改到100分"批量优化',
        output: `理由：${to100Reason}`,
        outChars: to100Reason.length
      });
    } catch { /* 台账失败不影响运行 */ }

    // scoreOnce 要的是 .modal-body（它自己会去找 #scoreResult）
    const body = out.closest('.modal-body') || out.parentElement;
    const origin = lastReport;
    const snap = typeof opts.snapshot === 'function' ? opts.snapshot() : null;
    const log = [];
    stopTo100 = false;
    btn.disabled = true;
    btn.textContent = '正在往 100 分改…';
    const box = out.querySelector('#scoreTo100');
    if (box) box.hidden = false;

    const logHtml = () => log.map(r => {
      const right = r.to === null ? '' : ` → <b>${r.to}</b>`;
      return `<li data-state="${r.state}">
        <span class="s100-r">第 ${r.round} 轮</span>
        <span class="s100-n">${r.from}${right}</span>
        <span class="small muted">${esc(r.note || '')}</span>
      </li>`;
    }).join('');

    // render 会重建 DOM，所以每次都要重新查节点，不能缓存
    const paint = () => {
      const b = out.querySelector('#scoreTo100');
      if (b) b.hidden = false;
      const t = out.querySelector('#s100Title');
      if (t) t.textContent = log.length ? `第 ${log[log.length - 1].round} 轮` : '准备中…';
      const l = out.querySelector('#s100Log');
      if (l) l.innerHTML = logHtml();
      const n = out.querySelector('#s100Note');
      if (n) n.textContent = '每一轮：评分 → 改掉能改的 → 重新评分。中途可以停下。';
    };
    paint();

    let report = lastReport;
    let stall = 0;
    let reason = '';

    for (let round = 1; round <= TO100_ROUNDS; round++) {
      if (stopTo100) { reason = '你叫停了'; break; }
      // 面板被关掉就别再跑了：用户已经走了，后台还在烧 API 是浪费
      if (!out.isConnected) { reason = '面板已关闭'; break; }
      if (report.total >= 100) { reason = '已经到 100 分'; break; }

      const todo = dedupePatches((report.issues || []).filter(x => x.patch && !applied.has(patchKey(x.patch))));
      const entry = { round, from: report.total, to: null, state: 'run', note: '' };
      log.push(entry);

      if (!todo.length) {
        entry.state = 'stop';
        entry.note = '没有能直接落地的改法了（评委只给了文字建议）';
        paint();
        reason = '改不动了：剩下的问题没有可执行的改法';
        break;
      }

      entry.note = `正在改 ${todo.length} 处…`;
      paint();
      const t = out.querySelector('#s100Title');
      if (t) t.textContent = `第 ${round} 轮：正在改 ${todo.length} 处`;

      let ok = 0;
      for (const it of todo) {
        try {
          const r = await opts.onApply(it.patch, it);
          if (r && r.ok === false) throw new Error(r.msg || '没改成');
          // 剧本页的正文在页面闭包里，改完得把新文本递回来，下一轮才评的是新稿
          if (r && typeof r.text === 'string') text = r.text;
          applied.add(patchKey(it.patch));
          ok++;
        } catch { /* 单条失败不中断：可能是这一条跟别的冲突，或者越界了 */ }
      }
      entry.note = ok === todo.length ? `改掉 ${ok} 处` : `改掉 ${ok}/${todo.length} 处，其余越界或冲突`;
      if (!ok) {
        entry.state = 'stop';
        entry.note = '一条都没落下去';
        paint();
        reason = '改法一条都落不下去（稿子里找不到对应位置）';
        break;
      }
      if (stopTo100) { reason = '你叫停了'; paint(); break; }

      entry.note += ' · 重新评分';
      paint();
      const t2 = out.querySelector('#s100Title');
      if (t2) t2.textContent = `第 ${round} 轮：重新评分…`;

      const next = await scoreOnce(body, { round: round + 1 });
      lastReport = next;
      await rememberBrief(next);
      entry.to = next.total;
      entry.state = next.total > report.total ? 'up' : 'flat';
      paint();

      if (next.total >= 100) { report = next; reason = '到 100 分了'; break; }
      if (next.total <= report.total) {
        stall++;
        if (stall >= 2) {
          report = next;
          reason = '连着两轮没涨：剩下的问题改不动了（改法在互相抵消，或者评委不认）';
          break;
        }
      } else stall = 0;
      report = next;
    }
    if (!reason) reason = `跑满 ${TO100_ROUNDS} 轮`;

    lastReport = report;
    render(out, report, { busy: false });
    const b2 = out.querySelector('#scoreTo100');
    if (b2) b2.hidden = false;
    const t2 = out.querySelector('#s100Title');
    if (t2) t2.textContent = report.total >= 100 ? '已到 100 分' : '冲刺结束';
    const l2 = out.querySelector('#s100Log');
    if (l2) l2.innerHTML = logHtml();
    const n2 = out.querySelector('#s100Note');
    if (n2) {
      // 给个明确的结束标记：外部（测试 / 以后的自动化）不用去猜文案
      n2.dataset.done = '1';
      n2.textContent = report.total >= 100
        ? `${reason}。七个维度都挑不出问题了。`
        : `${reason}。当前 ${report.total} 分；想接着改可以再点「重新评分」，或者直接看上面还差哪一维。`;
    }

    if (snap !== null) {
      // 撤销要回到"开始冲刺之前"那份稿子和那份报告
      undoBatch = { snap, ok: log.filter(x => x.to !== null).length, report: origin };
      showUndo(out);
    }
    toast(report.total >= 100 ? '已经改到 100 分' : `${reason}，当前 ${report.total} 分`, report.total >= 100 ? 'ok' : 'warn');
  }

  function showUndo(out) {
    const bar = out.querySelector('.score-undo');
    if (!bar) return;
    if (!undoBatch) { bar.hidden = true; return; }
    bar.hidden = false;
    const text = bar.querySelector('[data-undo-text]');
    if (text) text.textContent = `刚刚全改了 ${undoBatch.ok} 处`;
    const btn = bar.querySelector('[data-undo]');
    if (!btn || btn.dataset.bound === '1') return;
    btn.dataset.bound = '1';
    btn.addEventListener('click', async () => {
      if (!undoBatch) return;
      if (typeof opts.restore !== 'function') { toast('这一页不能撤销', 'warn'); return; }
      btn.disabled = true;
      btn.textContent = '正在撤销…';
      try {
        await opts.restore(undoBatch.snap);
        // 稿子回到改之前，报告也得跟着回去——否则分数还停在改完的那一版，看着像没撤销
        if (undoBatch.report) lastReport = undoBatch.report;
        undoBatch = null;
        applied.clear();
        const fresh = (lastReport || {});
        viewDiff = null;
        viewWhy = [];
        render(out, fresh, { busy: false });
        setHint('已撤销，稿子回到全改之前。');
        toast('已撤销这次全改', 'ok');
      } catch (e) {
        btn.disabled = false;
        btn.textContent = '撤销这次全改';
        toast('撤销失败：' + ((e && e.message) || e), 'err');
      }
    });
  }

  async function save(report, out) {
    try {
      const list = (await getMeta(SAVE_KEY)) || [];
      const arr = Array.isArray(list) ? list : [];
      arr.unshift({
        id: 'sc' + Date.now(),
        at: Date.now(),
        kind,
        track: report.track,
        title: opts.title || '',
        total: report.total,
        grade: gradeOf(report.total).letter,
        source: report.source,
        dims: Object.fromEntries(DIMENSIONS.map(d => [d.id, (report.dims[d.id] || {}).score ?? null])),
        issues: (report.issues || []).slice(0, 3)
      });
      await setMeta(SAVE_KEY, arr.slice(0, MAX_SAVED));
      showHistory(out);
      toast('已存档，换设备前记得导出备份', 'ok');
    } catch (e) {
      toast('存档失败：' + (e.message || e), 'err');
    }
  }

  async function showHistory(out) {
    const box = out.querySelector('#scoreHistory');
    if (!box) return;
    const list = (await getMeta(SAVE_KEY)) || [];
    const arr = Array.isArray(list) ? list.slice(0, 3) : [];
    if (!arr.length) { box.textContent = ''; return; }
    box.innerHTML = '最近评分：' + arr.map(r => {
      const d = new Date(r.at || Date.now());
      return `${esc(r.title || '未命名')} ${r.total}${esc(r.grade || '')}（${d.getMonth() + 1}-${d.getDate()}）`;
    }).join(' · ');
  }
}

/* ---------------- 辅助 ---------------- */

function wordLen(t) {
  return (String(t || '').replace(/\s/g, '').length) + ' 字';
}

function shortErr(e) {
  // 同一套上游翻译：429 要分清"余额不足"和"排队"，不能一律说成限流
  return shortLabel(classifyThrown(e));
}

/** 从成片项目里抽几帧压成 base64。画面是 /api/media 代理，同源，画布能读 */
async function framesOf(project, max = 4) {
  const shots = Array.isArray(project.shots) ? project.shots : [];
  const urls = [];
  for (const s of shots) {
    const c = project.clips && project.clips[s.no];
    const u = c && (c.still || c.url);
    if (u) urls.push(u);
    if (urls.length >= max) break;
  }
  const out = [];
  for (const u of urls) {
    try {
      const img = await loadImage(u);
      out.push(toJpeg(img, 512));
    } catch { /* 单帧失败就跳过 */ }
  }
  return out;
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('图打不开'));
    img.src = src;
  });
}

function toJpeg(img, maxW) {
  const nw = img.naturalWidth || img.width || maxW;
  const nh = img.naturalHeight || img.height || Math.round(maxW * 0.5625);
  const w = Math.min(maxW, nw);
  const h = Math.max(1, Math.round(nh * (w / nw)));
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const ctx = cv.getContext('2d');
  ctx.drawImage(img, 0, 0, w, h);
  return cv.toDataURL('image/jpeg', 0.62);
}

async function visionScore(frames, title) {
  const key = cleanKey(state.settings.apiKey);
  if (!key) return null;
  const prompt = buildVisionPrompt({ trackId: 'film', title }).replace('{N}', String(frames.length));
  const res = await fetch(state.settings.apiBase || '/api/chat', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': 'Bearer ' + key,
      'X-Studio-Key': key
    },
    body: JSON.stringify({
      model: 'glm-4v-flash',
      messages: [{
        role: 'user',
        content: [
          { type: 'text', text: prompt },
          ...frames.map(u => ({ type: 'image_url', image_url: { url: u } }))
        ]
      }],
      // 和文字评委一样固定在 0：同一批帧评两次要是两个分，用户没法判断改没改好
      temperature: 0,
      max_tokens: 900
    }),
    signal: AbortSignal.timeout(90000)
  });
  if (!res.ok) throw new Error('视觉模型 HTTP ' + res.status);
  const j = await res.json();
  const content = j && j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content;
  return parseVision(content || '');
}
