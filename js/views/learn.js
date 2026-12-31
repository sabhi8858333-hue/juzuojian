/**
 * 学习素材 —— 补上课上没听懂、走神漏掉的那一段，不另做一套题库。
 *
 * 老师的说法：编导专业的理论学习够用，问题是「不知道怎么拍」。
 * 所以这一页只做两件事：
 *   ① 把可信的课程 / 文章 / UP 主按能力排好，点开就能看
 *   ② 把福建红色、戏曲、非遗、民俗题材按可拍摄性整理好，点一下带去创作
 *
 * 不做：不做刷题排名、不自动评分、不把学习时长换算成经验值。
 */
import { RESOURCES, KIND_LABEL, quizOf, quizPassedIds, markQuizPassed, markSeen } from '../course-resources.js';
import { MINTAI_ITEMS, MINTAI_DOMAINS, searchMintai } from '../mintai-kb.js';
import { esc, $, $$, toast, openModal } from '../ui.js';
import { navigate } from '../router.js';

export const TITLE = '学习素材';
export const SUBTITLE = '补一课 · 找题材 · 直接去拍';

let tab = 'course';
let pendingDomain = '';

// 灵感锚点：只做公开账号索引，不搬运视频、不内嵌、不编造播放数据。
// 选它们的理由：分别对应「分镜再创作」「拉片审美」「实拍流程」「生活分镜」四种可迁移手法。
const IDEAS = [
  { name: '老白的分镜', tag: '分镜是再创作', what: '把文字转成镜头时，先想「画面里发生什么变化」，再想景别和机位。', use: '拆镜头前先问自己：这一镜和上一镜比，观众多知道了什么？', url: 'https://search.bilibili.com/all?keyword=老白的分镜' },
  { name: '伍先生的电影笔记', tag: '拉片审美', what: '用「拉片」把成片拆回创作决定：为什么这里用这个镜头、这段节奏。', use: '写完一场戏，找一部同类短片拉一遍，记下 3 个可借的镜头决定。', url: 'https://search.bilibili.com/all?keyword=伍先生的电影笔记' },
  { name: '影视飓风', tag: '实拍流程', what: '从策划、器材到现场执行，展示真实拍摄里的问题和取舍。', use: '生成拍摄清单后，对着真实设备的限制改一遍，别只写理想清单。', url: 'https://search.bilibili.com/all?keyword=影视飓风' },
  { name: '夸利亚Qualia', tag: '生活分镜', what: '用普通设备把日常拍出电影感，重点是分镜思路和运镜。', use: '没有器材时，先用手机拍同一场戏的两种机位，比较哪一种更贴人物。', url: 'https://search.bilibili.com/all?keyword=夸利亚Qualia' }
];

export function mount(root) {
  try {
    const t = sessionStorage.getItem('studio:learn:tab');
    if (t === 'topic' || t === 'idea' || t === 'course') tab = t;
    sessionStorage.removeItem('studio:learn:tab');
    const d = sessionStorage.getItem('studio:learn:domain');
    if (d) { pendingDomain = d; sessionStorage.removeItem('studio:learn:domain'); }
  } catch { /* ignore */ }
  render(root);
}

function render(root) {
  root.innerHTML = `
    <section class="ft-learn-head">
      <div>
        <div class="ft-kicker">闽台文化资料</div>
        <div class="ft-learn-title">课没听懂，先来这里补一段。</div>
        <div class="ft-learn-sub">课程链接公开可查；${MINTAI_ITEMS.length} 条福建题材，每条都带出处。这里只做索引，不搬运，也不编造。</div>
      </div>
      <div class="ft-learn-stamp" aria-hidden="true">闽台</div>
    </section>
    <div class="seg" id="learnTabs" style="margin-bottom:14px">
      <button class="seg-btn ${tab === 'course' ? 'on' : ''}" data-t="course">① 课程与方法</button>
      <button class="seg-btn ${tab === 'topic' ? 'on' : ''}" data-t="topic">② 福建题材</button>
      <button class="seg-btn ${tab === 'idea' ? 'on' : ''}" data-t="idea">③ 参考账号</button>
    </div>
    <div id="learnBody"></div>`;
  $$('#learnTabs [data-t]', root).forEach(b => {
    b.onclick = () => { tab = b.dataset.t; render(root); };
  });
  const body = $('#learnBody', root);
  if (tab === 'topic') topicView(body);
  else if (tab === 'idea') ideaView(body);
  else courseView(body);
}

/* ---------------- 参考账号 ---------------- */

function ideaView(body) {
  body.innerHTML = `
    <section class="card">
      <div class="card-h"><div class="card-t">参考账号</div><span class="small muted">4 个公开账号 · 不搬运视频 · 点开跳到 B 站搜索页</span></div>
      <div class="card-b">
        <div class="notice info" style="margin-bottom:12px;line-height:1.8">
          这页只放账号入口，不放视频。点开会到 B 站搜索页，内容归原作者所有。
        </div>
        ${IDEAS.map((it, i) => `
          <div style="padding:12px 0;border-bottom:1px solid var(--line,#eee)">
            <div class="row-between" style="gap:10px;flex-wrap:wrap">
              <div style="flex:1;min-width:240px">
                <b>${esc(it.name)}</b> <span class="small muted">· ${esc(it.tag)}</span>
                <div class="small" style="margin-top:5px;line-height:1.8">看什么：${esc(it.what)}</div>
                <div class="small" style="margin-top:3px;line-height:1.8">怎么用：${esc(it.use)}</div>
              </div>
              <a class="btn btn-sm" href="${esc(it.url)}" target="_blank" rel="noopener">去 B 站看 ↗</a>
            </div>
          </div>`).join('')}
        <div class="small muted" style="margin-top:12px;line-height:1.8">
          看完可以回创作工坊试一遍，把用到的写法记进每次保存时的「决策日志」。
        </div>
      </div>
    </section>`;
}

/* ---------------- 课程与方法 ---------------- */

function courseView(body) {
  const kinds = [...new Set(RESOURCES.map(r => r.kind))];
  const passed = quizPassedIds();
  let kind = '全部';
  let keyword = '';

  body.innerHTML = `
    <section class="card">
      <div class="card-h"><div class="card-t">课程与方法</div><span class="small muted">${RESOURCES.length} 条 · 点开看为什么推荐</span></div>
      <div class="card-b">
        <div class="row" style="gap:8px;flex-wrap:wrap;margin-bottom:10px">
          <button class="btn btn-sm btn-primary" data-kind="全部">全部</button>
          ${kinds.map(k => `<button class="btn btn-sm" data-kind="${esc(k)}">${esc(KIND_LABEL[k] || k)}</button>`).join('')}
          <input class="input" id="resSearch" placeholder="搜：潜台词、分镜、导演、南音" style="flex:1;min-width:180px" />
        </div>
        <div id="resList"></div>
      </div>
    </section>`;

  const paint = () => {
    let rows = keyword ? RESOURCES.filter(r => (r.title + r.org + r.why + r.ability).includes(keyword)) : RESOURCES.slice();
    if (kind !== '全部') rows = rows.filter(r => r.kind === kind);
    rows = rows.slice(0, 30);
    $('#resList', body).innerHTML = rows.length ? rows.map(r => `
      <div style="padding:10px 0;border-bottom:1px solid var(--line,#eee)" class="row-between">
        <div style="flex:1;min-width:240px">
          <b>${esc(r.title)}</b> ${passed.includes(r.id) ? '<span class="small" style="color:#1b6e3c">✓ 快测已过</span>' : ''}
          <div class="small muted" style="margin-top:3px">${esc(r.org || '')} · ${esc(KIND_LABEL[r.kind] || r.kind)} · ${esc(r.ability || '')} ${r.duration ? '· ' + esc(r.duration) : ''}</div>
          <div class="small" style="margin-top:4px;line-height:1.7">${esc(r.why || '')}</div>
        </div>
        <button class="btn btn-sm" data-res="${esc(r.id)}">看详情 →</button>
      </div>`).join('') : '<div class="small muted">没找到。换个关键词，或者点「全部」。</div>';

    $$('[data-res]', body).forEach(b => {
      b.onclick = () => {
        const r = RESOURCES.find(x => x.id === b.dataset.res);
        if (!r) return;
        markSeen(r.id);
        const q = quizOf(r.id);
        const foot = `<a class="btn btn-sm btn-primary" href="${esc(r.url)}" target="_blank" rel="noopener">打开课程 ↗</a>` +
          (q ? '<button class="btn btn-sm" id="resQuiz">做个快测</button>' : '');
        const m = openModal({
          title: r.title,
          body: `<div class="small" style="line-height:2">
              <b>来源</b>：${esc(r.org || '—')}<br>
              <b>练什么</b>：${esc(r.ability || '—')}<br>
              <b>为什么推荐</b>：${esc(r.why || '')}<br>
              <b>核验</b>：${esc(r.verifiedAt || '')} ${r.free ? '· 免费' : ''}
            </div><div id="quizBox" style="margin-top:12px"></div>`,
          footer: foot,
          width: 600
        });
        if (q) {
          $('#resQuiz', m.el).onclick = () => {
            $('#quizBox', m.el).innerHTML = `<div class="small" style="line-height:1.9"><b>${esc(q.q || q.question || '')}</b><br>` +
              (q.options || []).map((o, i) => `<label style="display:block;margin-top:6px"><input type="radio" name="qopt" value="${i}"> ${esc(o)}</label>`).join('') +
              `<button class="btn btn-sm" id="quizGo" style="margin-top:10px">提交</button></div>`;
            $('#quizGo', m.el).onclick = () => {
              const sel = $('#quizBox input[name=qopt]:checked', m.el);
              if (!sel) { toast('先选一个答案', 'warn'); return; }
              const idx = Number(sel.value);
              const ok = idx === Number(q.answer);
              if (ok) { markQuizPassed(r.id); toast('对了，这一课算看过'); }
              else toast('再看一眼课程，答案不对', 'warn');
              $('#quizBox', m.el).innerHTML = `<div class="small">${esc(q.explain || (ok ? '答对了' : '再看看课程'))}</div>`;
            };
          };
        }
      };
    });
  };
  $$('[data-kind]', body).forEach(b => {
    b.onclick = () => {
      kind = b.dataset.kind;
      $$('[data-kind]', body).forEach(x => x.classList.toggle('btn-primary', x === b));
      paint();
    };
  });
  $('#resSearch', body).oninput = e => { keyword = e.target.value.trim(); paint(); };
  paint();
}

/* ---------------- 福建题材 ---------------- */

function topicView(body) {
  let filter = 'all';
  let keyword = '';
  const validDomain = pendingDomain && (pendingDomain === 'red' || MINTAI_DOMAINS.some(d => d.id === pendingDomain));
  if (validDomain) filter = pendingDomain;
  pendingDomain = '';
  const redCount = MINTAI_ITEMS.filter(i => /古田|长征|红色|革命/.test(i.name + i.one + (i.facts || []).join(''))).length;
  const countOf = id => id === 'all' ? MINTAI_ITEMS.length : (id === 'red' ? redCount : MINTAI_ITEMS.filter(i => i.domain === id).length);

  body.innerHTML = `
    <section class="card">
      <div class="card-h"><div class="card-t">福建题材库</div><span class="small muted">红色、剧种、非遗、方言、地标、民俗、工艺。写之前先查，写完能说清出处。</span></div>
      <div class="card-b">
        <div class="row" style="gap:8px;flex-wrap:wrap;margin-bottom:10px">
          <button class="btn btn-sm ${filter === 'all' ? 'btn-primary' : ''}" data-f="all">全部 ${countOf('all')}</button>
          <button class="btn btn-sm ${filter === 'red' ? 'btn-primary' : ''}" data-f="red">红色题材 ${redCount}</button>
          ${MINTAI_DOMAINS.map(d => `<button class="btn btn-sm ${filter === d.id ? 'btn-primary' : ''}" data-f="${esc(d.id)}">${esc(d.name)} ${countOf(d.id)}</button>`).join('')}
          <input class="input" id="topicQ" placeholder="搜：南音、歌仔戏、古田、簪花" style="flex:1;min-width:180px" />
        </div>
        <div id="topicBox"></div>
      </div>
    </section>`;

  const paint = () => {
    let rows = keyword ? searchMintai(keyword) : MINTAI_ITEMS.slice();
    if (filter === 'red') rows = rows.filter(i => /古田|长征|红色|革命/.test(i.name + i.one + (i.facts || []).join('')));
    else if (filter !== 'all') rows = rows.filter(i => i.domain === filter);
    rows = rows.slice(0, 30);
    $('#topicBox', body).innerHTML = rows.length ? rows.map(i => `
      <div class="row-between ft-topic" data-domain="${esc(i.domain)}" style="flex-wrap:wrap">
        <div style="flex:1;min-width:260px">
          <span class="ft-domain">${esc((MINTAI_DOMAINS.find(d => d.id === i.domain) || {}).name || i.domain)}</span><b>${esc(i.name)}</b> <span class="small muted">${esc(i.verify || '')}</span>
          <div class="small" style="margin-top:4px;line-height:1.7">${esc(i.one || '')}</div>
          <div class="small muted" style="margin-top:4px">出处：${esc((i.sources || []).map(s => s.t).join('、') || '见条目')}</div>
        </div>
        <div class="row" style="gap:6px;flex-wrap:wrap">
          <button class="btn btn-sm" data-detail="${esc(i.id)}">看细节</button>
          <button class="btn btn-sm btn-primary" data-use="${esc(i.id)}">用这个题材去创作 →</button>
        </div>
      </div>`).join('') : '<div class="small muted">没找到。换个关键词或筛选。</div>';

    $$('[data-detail]', body).forEach(b => {
      b.onclick = () => {
        const i = MINTAI_ITEMS.find(x => x.id === b.dataset.detail);
        if (!i) return;
        openModal({
          title: i.name + (i.aka ? '（' + i.aka + '）' : ''),
          body: `<div class="small" style="line-height:2">
              <b>一句话</b>：${esc(i.one || '')}<br><br>
              <b>可核验事实</b><br>${(i.facts || []).map(x => '· ' + esc(x)).join('<br>')}<br><br>
              <b>创作可用点</b><br>${(i.creative || []).map(x => '· ' + esc(x)).join('<br>')}<br><br>
              <b>别写错</b><br>${(i.taboo || []).map(x => '· ' + esc(x)).join('<br>')}<br><br>
              <b>出处</b><br>${(i.sources || []).map(s => '· ' + esc(s.t) + (s.u ? '：' + esc(s.u) : '')).join('<br>')}
            </div>`,
          width: 680
        });
      };
    });
    $$('[data-use]', body).forEach(b => {
      b.onclick = () => {
        try { sessionStorage.setItem('studio:creation:pickTopic', b.dataset.use); } catch { /* ignore */ }
        toast('已带上题材，去写大纲吧');
        navigate('create');
      };
    });
  };
  $$('[data-f]', body).forEach(b => {
    b.onclick = () => {
      filter = b.dataset.f;
      $$('[data-f]', body).forEach(x => x.classList.toggle('btn-primary', x === b));
      paint();
    };
  });
  $('#topicQ', body).oninput = e => { keyword = e.target.value.trim(); paint(); };
  paint();
}
