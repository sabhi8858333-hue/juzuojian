/**
 * 素材库
 *
 * 两个视图：
 *   我的素材 —— 自己新增、批量导入、从现成库加入的
 *   现成素材 —— 内置的 159 条（含导演手法卡、动作走位卡、剧作法知识卡与生活词库），每条带出处和"为什么成立"
 *
 * 现成素材不写进数据库，只在这里浏览；点"加入"才复制一份进自己的库。
 * 这样内置库以后更新不会覆盖用户改过的内容。
 */
import {
  state, MATERIAL_CATS, saveMaterial, deleteMaterial, materialCounts,
  adoptPresets, adoptedPresetIds, restorePreset, isPresetModified
} from '../store.js';
import { PRESET_MATERIALS, PRESET_WORKS, presetCounts, searchPresets, recommendRefs, flipDeck, flipCardOf } from '../library-presets.js';
import { MINPAI_THEMES, MINPAI_MATERIALS, minpaiCounts, verifyCounts, searchMinpai, themeById } from '../minpai-presets.js';
import { esc, $, toast, copyText, confirmDialog, openModal, relTime } from '../ui.js';

export const TITLE = '素材库';
export const SUBTITLE = '找细节和手法——点卡片看全文，生成时直接引用';

/** 学一学卡组的规模（手法+剧作法），挂在分区按钮上 */
const FLIP_COUNT = PRESET_MATERIALS.filter(m => m.cat === '手法' || m.cat === '剧作法').length;

const CAT_COLOR = {
  人物: '#b8472f',
  场景: '#3a7a5c',
  道具: '#a9762a',
  金句: '#4a5a8a',
  桥段: '#8a4a7a',
  思路: '#5a6b7a',
  手法: '#2f6e7a',
  剧作法: '#6b4a8a'
};

export function mount(root) {
  // 自己的素材为空时，直接给他看现成的那 159 条。
  // 之前默认停在「我的素材」，新用户打开就是一片空白——
  // 他根本不知道还有另一个标签页里有东西，只会以为这功能是空的。
  let mode = state.materials.length ? 'mine' : 'preset';
  let cat = '全部';
  let keyword = '';
  let pCat = '全部';
  let pKeyword = '';
  let pWork = '全部';
  // 闽派素材：题材 + 技法双维度筛选（与现成素材最大的不同）
  let mTheme = '全部';
  let mCat = '全部';
  let mKeyword = '';

  root.innerHTML = `
    <div class="seg" id="modeSeg">
      <button class="seg-btn on" data-m="mine">我的素材 <span class="badge" id="mineNum">0</span></button>
      <button class="seg-btn" data-m="preset">现成素材 <span class="badge">${PRESET_MATERIALS.length}</span></button>
      <button class="seg-btn" data-m="minpai">闽派素材 <span class="badge">${MINPAI_MATERIALS.length}</span></button>
      <button class="seg-btn" data-m="flip">学一学 <span class="badge" id="flipNum">${FLIP_COUNT}</span></button>
    </div>

    <div id="mineView">
      <div class="tabs" id="catTabs"></div>

      <div class="row-between" style="margin-bottom:16px;gap:12px;flex-wrap:wrap">
        <div class="row" style="gap:8px;flex:1;min-width:220px;max-width:420px">
          <input class="input" id="search" placeholder="搜名字、内容、标签…">
        </div>
        <div class="row" style="gap:8px">
          <button class="btn" id="btnBatch">批量导入</button>
          <button class="btn btn-ghost" id="btnRefs" title="按你的选题，从 72 条素材里反向找出值得拉片的片">参考片单</button>
          <button class="btn btn-primary" id="btnAdd">新增素材</button>
        </div>
      </div>

      <div class="mat-grid" id="grid"></div>
    </div>

    <div id="presetView" hidden>
      <div class="notice info block" style="margin-bottom:16px;line-height:1.9">
        这 ${PRESET_MATERIALS.length} 条分八类，写的时候直接用：<b>人物 / 场景 / 道具 / 金句 / 桥段</b>放进场景里，
        <b>思路</b>动笔前定结构，<b>手法</b>是往镜头里放的运镜 / 转场卡，<b>剧作法</b>是故事结构知识卡。<br>
        <b>点卡片看全文</b>；点「加入」复制进自己的素材库；在我的素材里点卡片右上角的 ⧉，内容直接复制给 AI。
        <details class="lib-src-note" style="margin-top:6px">
          <summary class="small muted" style="cursor:pointer">每类的详细用法与「引用素材」说明</summary>
          <div class="small muted" style="margin-top:6px;line-height:1.8">
            「思路」是动笔之前决定整部戏怎么搭（网剧、竖屏短剧、情景喜剧的结构）；「手法」模板可以直接粘进视频模型；
            「剧作法」含三幕 / 钩子 / 弧光 / 大师方法论。每条都写了<b>出处</b>和<b>为什么成立</b>；生成时勾选「引用素材」，勾中卡片的关键提示会自动带进提示词。
          </div>
        </details>
        <div class="small muted" style="margin-top:6px">「手法」类为导演手法卡：手法结构参考开源项目 ai-shortfilm-prompts（MIT）与 awesome-seedance（CC BY 4.0），内容为自行撰写的中文版。「剧作法」类为剧作知识卡：公开剧作理论与大师思想方法均为自撰转写，大师卡只标思想出处致谢，不引用原文句子。</div>
      </div>

      <div class="tabs" id="pCatTabs"></div>

      <details class="card mt-18" id="presetAllWords" style="margin-bottom:16px">
        <summary style="cursor:pointer;list-style:none;display:flex;align-items:center;gap:8px;padding:12px 20px;flex-wrap:wrap">
          <b>📖 全部词一览</b>
          <span class="small muted">不知道有什么词？点开逛——点任何词直接搜它</span>
        </summary>
        <div class="card-b" id="allWordsBox" style="padding-top:4px"></div>
      </details>

      <div class="row-between" style="margin-bottom:16px;gap:12px;flex-wrap:wrap">
        <div class="row" style="gap:8px;flex:1;min-width:260px;max-width:560px">
          <input class="input" id="pSearch" placeholder="搜名字、出处、说明、标签…">
          <select class="select" id="pWork" style="width:172px;flex:0 0 auto"></select>
        </div>
        <div class="row" style="gap:8px;flex:0 0 auto">
          <button class="btn" id="btnAdoptAll">整个分类加入</button>
        </div>
      </div>

      <div class="mat-grid" id="pGrid"></div>
    </div>

    <div id="minpaiView" hidden>
      <div class="notice info block" style="margin-bottom:16px;line-height:1.9">
        <b>闽派素材按题材板块组织</b>，回答的是「写什么」和「别写错」——现有 ${PRESET_MATERIALS.length} 条素材回答的是「怎么写」，两者叠加使用。<br>
        每条都带<b>出处</b>和<b>数据时间点</b>。<span style="color:var(--warn,#c80)">标「待核」的条目尚未找到权威出处，写作时不要当事实引用。</span>
      </div>

      <div class="tabs" id="mThemeTabs"></div>
      <div class="tabs" id="mCatTabs" style="margin-top:8px"></div>

      <div class="row-between" style="margin-bottom:16px;gap:12px;flex-wrap:wrap">
        <div class="row" style="gap:8px;flex:1;min-width:260px;max-width:520px">
          <input class="input" id="mSearch" placeholder="搜题材、人名、剧种、赛事…">
        </div>
        <span class="small muted" id="mStat"></span>
      </div>

      <div class="mat-grid" id="mGrid"></div>
    </div>

    <div id="flipView" hidden>
      <div class="notice info block" style="margin-bottom:16px;line-height:1.9">
        <b>先想，再翻</b>——这是学卡唯一要守的纪律。看完就翻等于又刷了一遍页面，脑子里过一遍答案再对照，才是记忆发生的时候。
        卡片是<b>手法卡</b>（运镜/转场/氛围/声音怎么写进提示词）与<b>剧作法卡</b>（结构与大师方法）；
        自评「模糊」的卡会排进再练队列，下次先出它们。数据只存在你自己的浏览器。
      </div>
      <div id="flipStage"></div>
    </div>
  `;

  const seg = $('#modeSeg', root);
  const mineView = $('#mineView', root), presetView = $('#presetView', root), minpaiView = $('#minpaiView', root);
  const catTabs = $('#catTabs', root), grid = $('#grid', root), search = $('#search', root);
  const pCatTabs = $('#pCatTabs', root), pGrid = $('#pGrid', root), pSearch = $('#pSearch', root);
  const btnAdoptAll = $('#btnAdoptAll', root), pWorkSel = $('#pWork', root);

  /* ---------------- 我的素材 ---------------- */

  function renderSeg() {
    const n = state.materials.length;
    const mineNum = $('#mineNum', root);
    if (mineNum) mineNum.textContent = String(n);
    seg.querySelectorAll('[data-m]').forEach(b => b.classList.toggle('on', b.dataset.m === mode));
    mineView.hidden = mode !== 'mine';
    presetView.hidden = mode !== 'preset';
    minpaiView.hidden = mode !== 'minpai';
    const flipView = $('#flipView', root);
    if (flipView) flipView.hidden = mode !== 'flip';
  }

  function renderTabs() {
    const counts = materialCounts();
    catTabs.innerHTML = ['全部', ...MATERIAL_CATS].map(c =>
      `<button class="tab ${cat === c ? 'on' : ''}" data-c="${esc(c)}">${esc(c)} <span class="badge" style="margin-left:4px">${counts[c] || 0}</span></button>`
    ).join('');
  }

  function filtered() {
    const k = keyword.trim().toLowerCase();
    let list = cat === '全部' ? state.materials : state.materials.filter(m => m.cat === cat);
    if (k) {
      list = list.filter(m =>
        (m.name || '').toLowerCase().includes(k) ||
        (m.body || '').toLowerCase().includes(k) ||
        (m.source || '').toLowerCase().includes(k) ||
        (m.tags || []).join(' ').toLowerCase().includes(k)
      );
    }
    return [...list].sort((a, b) => b.updatedAt - a.updatedAt);
  }

  /** 标签最多显示 n 个，多出来的收成 +N，避免卡片底部铺满小方块 */
  function tagHtml(tags, n = 3, skip = '') {
    const list = (tags || []).filter(t => t && t !== skip);
    const shown = list.slice(0, n);
    const rest = list.length - shown.length;
    return shown.map(t => `<span class="tag">${esc(t)}</span>`).join('')
      + (rest > 0 ? `<span class="tag" title="${esc(list.slice(n).join('、'))}">+${rest}</span>` : '');
  }

  function renderGrid() {
    const list = filtered();
    if (!list.length) {
      const has = state.materials.length > 0;
      grid.innerHTML = `<div class="empty" style="grid-column:1/-1;padding:60px 20px">
        <div class="empty-t">${keyword || has ? '没有匹配的素材' : '这里还空着'}</div>
        <div class="empty-d">${keyword || has
          ? '换个词试试，或者切到「现成素材」看看'
          : '可以去「现成素材」里挑 159 条现成素材，<br>也可以自己新增、批量导入。'}</div>
        ${(!keyword && !has) ? `<div style="margin-top:16px"><button class="btn btn-primary" id="emptyGoPreset">去看现成素材</button></div>` : ''}
      </div>`;
      const go = $('#emptyGoPreset', root);
      if (go) go.addEventListener('click', () => { mode = 'preset'; renderSeg(); renderPresetTabs(); renderPresetGrid(); });
      return;
    }
    grid.innerHTML = list.map(m => `
      <div class="mat-card" data-id="${m.id}">
        <div class="mat-acts">
          ${(m.presetId && isPresetModified(m)) ? `<button class="btn-icon" data-act="restore" title="改坏了？还原成原版" style="width:24px;height:24px">↺</button>` : ''}
          <button class="btn-icon" data-act="copy" title="复制内容" style="width:24px;height:24px">⧉</button>
          <button class="btn-icon" data-act="del" title="删除" style="width:24px;height:24px">✕</button>
        </div>
        <div class="mat-name">
          <span class="cat-dot" style="background:${CAT_COLOR[m.cat] || '#999'}"></span>
          ${esc(m.name)}
        </div>
        ${m.source ? `<div class="mat-src">${esc(m.source)}</div>` : ''}
        ${m.body ? `<div class="mat-body">${esc(m.body)}</div>` : ''}
        <div class="mat-foot">
          <span class="tag">${esc(m.cat)}</span>
          ${tagHtml(m.tags, 2, '现成素材')}
          <span class="grow"></span>
          <span class="small muted" style="font-size:10.5px">${relTime(m.updatedAt)}</span>
        </div>
      </div>`).join('');
  }

  /* ---------------- 现成素材 ---------------- */

  function renderPresetTabs() {
    const counts = presetCounts();
    pCatTabs.innerHTML = ['全部', ...MATERIAL_CATS].map(c =>
      `<button class="tab ${pCat === c ? 'on' : ''}" data-pc="${esc(c)}">${esc(c)} <span class="badge" style="margin-left:4px">${counts[c] || 0}</span></button>`
    ).join('');
  }

  /* R3（2026-11-22 测试用户反馈"不知道这一百多条都有啥词"）：
     按类分组的标签墙，点任何词=直接搜它。让词库能"逛"。 */
  function renderAllWords() {
    const box = $('#allWordsBox', root);
    if (!box) return;
    const cats = MATERIAL_CATS.filter(c => PRESET_MATERIALS.some(m => m.cat === c));
    box.innerHTML = cats.map(c => {
      const words = PRESET_MATERIALS.filter(m => m.cat === c).map(m => m.name);
      if (!words.length) return '';
      return `<div style="margin-bottom:10px">
        <div class="small muted" style="margin-bottom:6px"><b>${esc(c)}</b>（${words.length}）</div>
        <div class="chips" style="display:flex;flex-wrap:wrap;gap:6px">
          ${words.map(w => `<button type="button" class="chip" data-w="${esc(w)}" data-c="${esc(c)}">${esc(w)}</button>`).join('')}
        </div>
      </div>`;
    }).join('');
    box.addEventListener('click', e => {
      const chip = e.target.closest('[data-w]');
      if (!chip) return;
      pKeyword = chip.dataset.w;
      pCat = chip.dataset.c;
      pWork = '全部';
      pSearch.value = pKeyword;
      renderPresetTabs();
      renderWorkOptions();
      renderPresetGrid();
      box.closest('details').open = false;
      pGrid.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }

  function renderPresetGrid() {
    const list = searchPresets(pCat, pKeyword, pWork);
    const have = adoptedPresetIds();
    const left = list.filter(m => !have.has(m.id)).length;

    btnAdoptAll.disabled = left === 0;
    btnAdoptAll.textContent = left === 0
      ? `这 ${list.length} 条已经都在我的素材里`
      : `把${pCat === '全部' ? '这 ' + left + ' 条' : '「' + pCat + '」的 ' + left + ' 条'}加入我的素材`;

    if (!list.length) {
      pGrid.innerHTML = `<div class="empty" style="grid-column:1/-1;padding:60px 20px">
        <div class="empty-t">没有匹配的素材</div>
        <div class="empty-d">试试「旗袍」「教父」「结尾」这类词</div>
      </div>`;
      return;
    }

    pGrid.innerHTML = list.map(m => {
      const got = have.has(m.id);
      return `
      <div class="mat-card preset-card" data-pid="${m.id}">
        <div class="mat-name">
          <span class="cat-dot" style="background:${CAT_COLOR[m.cat] || '#999'}"></span>
          ${esc(m.name)}
        </div>
        <div class="mat-src">${esc(m.source)}</div>
        <div class="mat-body">${esc(m.body)}</div>
        ${m.why ? `<div class="mat-why"><b>为什么成立</b>${esc(m.why)}</div>` : ''}
        <div class="mat-foot">
          <span class="tag">${esc(m.cat)}</span>
          ${tagHtml(m.tags, 3)}
          <span class="grow"></span>
          <button class="btn btn-sm ${got ? 'btn-ghost' : ''}" data-adopt="${m.id}" ${got ? 'disabled' : ''}>
            ${got ? '已加入' : '加入'}
          </button>
        </div>
      </div>`;
    }).join('');
  }

  async function adopt(list, label) {
    if (!list.length) return;
    pGrid.classList.add('is-busy');
    try {
      const { added, skipped } = await adoptPresets(list);
      // 加完把"我的素材"的筛选清掉：否则用户之前搜过别的词，
      // 切回去看不到刚加的那条，会以为没成功。
      if (added) {
        keyword = '';
        cat = '全部';
        if (search) search.value = '';
      }
      pGrid.classList.remove('is-busy');
      renderTabs();
      renderGrid();
      renderSeg();
      renderPresetGrid();
      if (added && skipped) toast(`${label}：加入 ${added} 条，${skipped} 条本来就有`, 'ok');
      else if (added) toast(`${label}：加入 ${added} 条`, 'ok');
      else toast('这些已经在你的素材库里了', 'warn');
    } catch (e) {
      pGrid.classList.remove('is-busy');
      toast('加入失败：' + (e.message || e), 'err');
    }
  }

  /* ---------------- 现成素材全文预览 ---------------- */
  /* 卡片上说明是被截断的（列表要密度），但想看全文不该逼人先加进来 */
  function openPreview(src) {
    const got = adoptedPresetIds().has(src.id);
    openModal({
      title: src.name,
      width: 560,
      body: `
        <div class="pv-src">${esc(src.source)}</div>
        <div class="pv-tags">
          <span class="tag">${esc(src.cat)}</span>
          ${(src.tags || []).map(t => `<span class="tag">${esc(t)}</span>`).join('')}
        </div>
        <div class="pv-sec">
          <div class="pv-k">内容</div>
          <div class="pv-txt">${esc(src.body)}</div>
        </div>
        <div class="pv-sec pv-why">
          <div class="pv-k">为什么成立</div>
          <div class="pv-txt">${esc(src.why)}</div>
        </div>`,
      footer: `<button class="btn" data-close>关闭</button>
               <button class="btn btn-primary" data-adopt-one ${got ? 'disabled' : ''}>
                 ${got ? '已在素材库' : '加入我的素材'}
               </button>`,
      onMount: (mask, close) => {
        const btn = mask.querySelector('[data-adopt-one]');
        btn.addEventListener('click', async () => {
          if (btn.disabled) return;
          btn.disabled = true;
          close();
          await adopt([src], `「${src.name}」`);
        });
      }
    });
  }

  /* ---------------- 编辑 ---------------- */

  function openEditor(mat) {
    const isNew = !mat;
    const m = mat || { cat: cat === '全部' ? '人物' : cat, name: '', body: '', tags: [] };
    const body = `
      <div class="field">
        <label class="field-label">分类</label>
        <div class="chips" id="mCat">
          ${MATERIAL_CATS.map(c => `<button type="button" class="chip ${m.cat === c ? 'on' : ''}" data-c="${c}">${c}</button>`).join('')}
        </div>
      </div>
      <div class="field">
        <label class="field-label">名字 / 标题</label>
        <input class="input" id="mName" value="${esc(m.name)}" placeholder="例：林晚 / 咖啡馆 / 那枚旧戒指 / 一句台词">
      </div>
      <div class="field">
        <label class="field-label">内容 <span class="field-hint">人物就写性格和说话方式，场景就写气味和光线</span></label>
        <textarea class="textarea" id="mBody" rows="7">${esc(m.body)}</textarea>
      </div>
      <div class="field">
        <label class="field-label">出处 <span class="field-hint">不是抄来的就留空</span></label>
        <input class="input" id="mSource" value="${esc(m.source || '')}" placeholder="例：《花样年华》2000 · 王家卫">
      </div>
      <div class="field" style="margin-bottom:0">
        <label class="field-label">标签 <span class="field-hint">用逗号分开</span></label>
        <input class="input" id="mTags" value="${esc((m.tags || []).join(','))}" placeholder="例：主角,隐忍,上海">
      </div>`;

    openModal({
      title: isNew ? '新增素材' : '编辑素材',
      width: 560,
      body,
      footer: `<button class="btn" data-close>取消</button>
               <button class="btn btn-primary" data-ok>保存</button>`,
      onMount: (modal, close) => {
        let picked = m.cat;
        modal.querySelector('#mCat').addEventListener('click', e => {
          const chip = e.target.closest('[data-c]');
          if (!chip) return;
          picked = chip.dataset.c;
          modal.querySelectorAll('#mCat .chip').forEach(c => c.classList.toggle('on', c === chip));
        });

        const submit = async () => {
          const name = modal.querySelector('#mName').value.trim();
          if (!name) { toast('名字总得有一个', 'warn'); return; }
          const tags = modal.querySelector('#mTags').value
            .split(/[,，\s]+/).map(s => s.trim()).filter(Boolean);
          await saveMaterial({
            id: m.id, cat: picked, name,
            body: modal.querySelector('#mBody').value,
            source: modal.querySelector('#mSource').value.trim(),
            // 手改过的，仍记着它来自哪条内置素材，避免重复加入
            presetId: m.presetId || '',
            tags,
            createdAt: m.createdAt
          });
          close();
          renderTabs();
          renderGrid();
          renderSeg();
          toast(isNew ? '已加入素材库' : '已更新', 'ok');
        };

        modal.querySelector('[data-ok]').addEventListener('click', submit);
        modal.querySelector('#mName').focus();
      }
    });
  }

  /* ---------------- 参考片单：按选题反向找值得拉片的片 ---------------- */

  $('#btnRefs', root).addEventListener('click', () => {
    const latest = state.scripts.length ? [...state.scripts].sort((a, b) => b.updatedAt - a.updatedAt)[0] : null;
    const presetText = latest
      ? `${(latest.genres || []).join('、')}${latest.logline ? '。' + latest.logline : ''}`
      : '';
    openModal({
      title: '参考片单',
      width: 600,
      body: `
        <div class="small muted" style="margin-bottom:10px;line-height:1.7">
          从 72 条带出处的素材里反向找出<strong>值得拉片的片</strong>（每条都注明为什么）。
          把你的选题或一句话故事贴进来；命中越多，片单越准。
        </div>
        <textarea class="ms-input" id="refsInput" rows="3"
          placeholder="例：宿舍矛盾。两个室友因为一台空调闹翻，谁都不肯先低头。">${esc(presetText)}</textarea>
        <div style="margin:10px 0">
          <button class="btn btn-primary btn-sm" id="refsGo">推荐片单</button>
          <span class="small muted" id="refsHint"></span>
        </div>
        <div id="refsList"></div>`,
      footer: `<button class="btn" data-close>关闭</button>`,
      onMount: (mask) => {
        const render = () => {
          const hay = mask.querySelector('#refsInput').value.trim();
          const box = mask.querySelector('#refsList');
          if (!hay) { toast('先写一句选题', 'warn'); return; }
          const latest = state.scripts.length ? [...state.scripts].sort((a, b) => b.updatedAt - a.updatedAt)[0] : null;
          const genres = latest && latest.updatedAt ? (latest.genres || []) : [];
          const works = recommendRefs(hay, genres);
          if (!works.length) {
            box.innerHTML = '<div class="small muted" style="padding:8px 0">内置素材没有直接命中的——换个更具体的说法再试，或者就当这里没参考，直接写。</div>';
            return;
          }
          box.innerHTML = works.map(w => `
            <div style="border-top:1px solid var(--line,#eee);padding:10px 4px">
              <div style="font-weight:bold;font-size:13.5px">🎬 ${esc(w.source)}　<span class="muted small">命中素材 ${w.count} 条</span></div>
              <div class="small" style="line-height:1.7;margin-top:4px">${esc(w.why)}</div>
              ${w.tags.length ? `<div class="small muted" style="margin-top:4px">${w.tags.map(t => '#' + esc(t)).join(' ')}</div>` : ''}
            </div>`).join('');
          mask.querySelector('#refsHint').textContent = `找到 ${works.length} 部值得拉片的片`;
        };
        mask.querySelector('#refsGo').addEventListener('click', render);
        mask.querySelector('#refsInput').addEventListener('keydown', e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) render(); });
      }
    });
  });

  /* ---------------- 批量导入 ---------------- */

  function openBatch() {
    const body = `
      <div class="notice info block" style="margin-bottom:12px">
        一行一条，格式：<b>名字｜内容｜标签</b>。内容、标签可以省略。
      </div>
      <div class="field" style="margin-bottom:8px">
        <label class="field-label">放到哪个分类</label>
        <div class="chips" id="bCat">
          ${MATERIAL_CATS.map((c, i) => `<button type="button" class="chip ${i === 0 ? 'on' : ''}" data-c="${c}">${c}</button>`).join('')}
        </div>
      </div>
      <textarea class="textarea" id="bText" rows="10" spellcheck="false"
        placeholder="林晚｜28岁，甲方项目经理，说话直，不解释｜主角,职场&#10;咖啡馆｜下午四点，光从百叶窗斜进来，空气里有肉桂味｜场景&#10;旧戒指｜内侧刻着一个日期｜道具"></textarea>`;

    openModal({
      title: '批量导入素材',
      width: 580,
      body,
      footer: `<button class="btn" data-close>取消</button><button class="btn btn-primary" data-ok>导入</button>`,
      onMount: (modal, close) => {
        let picked = MATERIAL_CATS[0];
        modal.querySelector('#bCat').addEventListener('click', e => {
          const chip = e.target.closest('[data-c]');
          if (!chip) return;
          picked = chip.dataset.c;
          modal.querySelectorAll('#bCat .chip').forEach(c => c.classList.toggle('on', c === chip));
        });

        modal.querySelector('[data-ok]').addEventListener('click', async () => {
          const raw = modal.querySelector('#bText').value;
          const lines = raw.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
          if (!lines.length) { toast('一行都没填', 'warn'); return; }
          let n = 0;
          for (const line of lines) {
            const parts = line.split(/[｜|]/).map(s => s.trim());
            const name = parts[0];
            if (!name) continue;
            await saveMaterial({
              cat: picked,
              name,
              body: parts[1] || '',
              tags: (parts[2] || '').split(/[,，\s]+/).filter(Boolean)
            });
            n++;
          }
          close();
          renderTabs();
          renderGrid();
          renderSeg();
          toast(`导入了 ${n} 条`, 'ok');
        });
      }
    });
  }

  /* ---------------- 交互 ---------------- */

  seg.addEventListener('click', e => {
    const b = e.target.closest('[data-m]');
    if (!b) return;
    mode = b.dataset.m;
    renderSeg();
    if (mode === 'preset') { renderPresetTabs(); renderWorkOptions(); renderPresetGrid(); }
    else if (mode === 'minpai') { renderMinpaiTabs(); renderMinpaiGrid(); }
    else if (mode === 'flip') { renderFlip(); }
    else { renderTabs(); renderGrid(); }
  });

  catTabs.addEventListener('click', e => {
    const tab = e.target.closest('[data-c]');
    if (!tab) return;
    cat = tab.dataset.c;
    renderTabs();
    renderGrid();
  });

  search.addEventListener('input', () => {
    keyword = search.value;
    renderGrid();
  });

  pCatTabs.addEventListener('click', e => {
    const tab = e.target.closest('[data-pc]');
    if (!tab) return;
    pCat = tab.dataset.pc;
    renderPresetTabs();
    renderPresetGrid();
  });

  /* ---------------- 学一学（翻转卡 · 检索练习） ---------------- */

  const FLIP_KEY = 'library:flip:fuzzy';
  function fuzzyIds() {
    try { const v = JSON.parse(localStorage.getItem(FLIP_KEY) || '[]'); return Array.isArray(v) ? v : []; }
    catch { return []; }
  }
  function saveFuzzy(ids) {
    try { localStorage.setItem(FLIP_KEY, JSON.stringify([...new Set(ids)])); } catch { /* 存不了就本次会话内有效 */ }
  }

  const flip = { queue: [], idx: 0, done: 0, open: false };

  function renderFlip() {
    const stage = $('#flipStage', root);
    if (!stage) return;
    const deck = flipDeck();
    const fuzzy = fuzzyIds();
    // 本轮队列：上次「模糊」的卡优先，其余按库序补足，一轮最多 12 张（3-7 分钟的微学习单元）
    const fuzzyCards = deck.filter(m => fuzzy.includes(m.id));
    const rest = deck.filter(m => !fuzzy.includes(m.id));
    flip.queue = [...fuzzyCards, ...rest].slice(0, 12).map(m => m.id);
    flip.idx = 0; flip.done = 0; flip.open = false;
    const headN = $('#flipNum', root);
    if (headN) headN.textContent = deck.length;

    if (!flip.queue.length) {
      stage.innerHTML = '<div class="small muted">卡组是空的</div>';
      return;
    }
    stage.innerHTML = `
      <div class="small muted" style="margin-bottom:10px">
        本轮 ${flip.queue.length} 张${fuzzyCards.length ? `（含再练 ${fuzzyCards.length} 张）` : ''} · 建议一轮 3-7 分钟，别贪多
      </div>
      <div id="flipCard"></div>`;
    paintFlipCard();
  }

  function paintFlipCard() {
    const stage = $('#flipStage', root);
    const cardBox = $('#flipCard', stage || root);
    if (!cardBox) return;
    if (flip.idx >= flip.queue.length) {
      const fuzzy = fuzzyIds();
      cardBox.innerHTML = `
        <section class="card" style="max-width:560px">
          <div class="card-b" style="line-height:1.9">
            <b>本轮完成 · ${flip.done} 张</b><br>
            <span class="small">「模糊」的卡已排进再练队列（当前队列 ${fuzzy.length} 张），下次进「学一学」会先出它们。
            翻卡的价值全在「先想再翻」——下次记得先在脑子里把答案说完。</span><br>
            <button class="btn btn-primary" id="flipAgain" style="margin-top:8px">再来一轮</button>
          </div>
        </section>`;
      const again = $('#flipAgain', cardBox);
      if (again) again.onclick = renderFlip;
      return;
    }
    const preset = PRESET_MATERIALS.find(m => m.id === flip.queue[flip.idx]);
    const card = preset ? flipCardOf(preset) : null;
    if (!card) { flip.idx++; paintFlipCard(); return; }
    const shown = flip.open;
    cardBox.innerHTML = `
      <section class="card" style="max-width:560px">
        <div class="card-h"><div class="card-t">${esc(card.name)}</div>
          <span class="small muted">${esc(card.cat)} · ${flip.idx + 1}/${flip.queue.length}</span></div>
        <div class="card-b" style="line-height:1.9">
          <div style="padding:14px;background:var(--accent-soft,#faeee9);border-radius:10px;font-size:15px">
            ${esc(card.front)}
          </div>
          ${shown ? `
          <div style="padding:12px 14px;border:1px solid var(--line,#e5e5e5);border-radius:10px;margin-top:10px;font-size:14px;white-space:pre-line">${esc(card.back)}</div>
          ${card.why ? `<div class="small muted" style="margin-top:8px;line-height:1.8"><b>为什么成立</b>：${esc(card.why)}</div>` : ''}
          <div class="small muted" style="margin-top:4px">出处：${esc(card.source)}</div>
          <div class="row" style="gap:8px;margin-top:12px;flex-wrap:wrap">
            <button class="btn" id="flipFuzzy">△ 模糊（排入再练）</button>
            <button class="btn btn-primary" id="flipKnown">✓ 记得</button>
          </div>` : `
          <button class="btn btn-primary" id="flipShow" style="margin-top:12px">翻开对照</button>`}
        </div>
      </section>`;
    const showBtn = $('#flipShow', cardBox);
    if (showBtn) showBtn.onclick = () => { flip.open = true; paintFlipCard(); };
    const kBtn = $('#flipKnown', cardBox);
    const fBtn = $('#flipFuzzy', cardBox);
    if (kBtn) kBtn.onclick = () => {
      saveFuzzy(fuzzyIds().filter(x => x !== preset.id));   // 答对就移出再练
      flip.done++; flip.idx++; flip.open = false;
      paintFlipCard();
    };
    if (fBtn) fBtn.onclick = () => {
      saveFuzzy([...fuzzyIds(), preset.id]);
      flip.done++; flip.idx++; flip.open = false;
      paintFlipCard();
    };
  }

  /* ---------------- 闽派素材（题材板块） ---------------- */

  function renderMinpaiTabs() {
    const counts = minpaiCounts();
    const box = $('#mThemeTabs', root);
    if (!box) return;
    box.innerHTML = ['全部', ...MINPAI_THEMES.map(t => t.name)].map(name =>
      `<button class="tab ${mTheme === name ? 'on' : ''}" data-mt="${esc(name)}">${esc(name)} <span class="badge" style="margin-left:4px">${counts[name] || 0}</span></button>`
    ).join('');
    box.querySelectorAll('[data-mt]').forEach(b => {
      b.onclick = () => { mTheme = b.dataset.mt; renderMinpaiTabs(); renderMinpaiGrid(); };
    });

    // 第二层：技法维度。两者是「且」关系
    const cbox = $('#mCatTabs', root);
    if (!cbox) return;
    const themeId = mTheme === '全部' ? '' : (MINPAI_THEMES.find(t => t.name === mTheme) || {}).id || '';
    const base = themeId ? MINPAI_MATERIALS.filter(m => m.theme === themeId) : MINPAI_MATERIALS;
    const cc = { 全部: base.length };
    for (const m of base) cc[m.cat] = (cc[m.cat] || 0) + 1;
    const cats = ['全部', ...MATERIAL_CATS.filter(c => cc[c])];
    cbox.innerHTML = cats.map(c =>
      `<button class="tab ${mCat === c ? 'on' : ''}" data-mc="${esc(c)}">${esc(c)} <span class="badge" style="margin-left:4px">${cc[c] || 0}</span></button>`
    ).join('');
    cbox.querySelectorAll('[data-mc]').forEach(b => {
      b.onclick = () => { mCat = b.dataset.mc; renderMinpaiTabs(); renderMinpaiGrid(); };
    });
  }

  function renderMinpaiGrid() {
    const grid2 = $('#mGrid', root);
    if (!grid2) return;
    const themeId = mTheme === '全部' ? '' : (MINPAI_THEMES.find(t => t.name === mTheme) || {}).id || '';
    const list = searchMinpai(themeId, mCat, mKeyword);
    const stat = $('#mStat', root);
    if (stat) {
      const v = verifyCounts();
      stat.innerHTML = `共 ${MINPAI_MATERIALS.length} 条 · 已核验 ${v.ok} · <span style="color:var(--warn,#c80)">待核 ${v.pending}</span>`;
    }

    if (!list.length) {
      grid2.innerHTML = `<div class="empty" style="grid-column:1/-1;padding:60px 20px">
        <div class="empty-t">没有匹配的素材</div>
        <div class="empty-d">试试「歌仔戏」「林祥谦」「戏剧节」这类词</div>
      </div>`;
      return;
    }

    // 已加入用户素材库的标成「已在素材库」，不重复加
    const adopted = adoptedPresetIds();

    grid2.innerHTML = list.map(m => {
      const t = themeById(m.theme);
      const pending = m.verify !== 'ok';
      const inLib = adopted.has('minpai:' + m.name);
      return `
      <div class="mat-card minpai-card" data-mid="${esc(m.name)}">
        <div class="mat-name">
          <span class="cat-dot" style="background:${CAT_COLOR[m.cat] || '#999'}"></span>
          ${esc(m.name)}
        </div>
        <div class="mat-src">
          ${t ? `<span class="tag" style="margin-right:6px">${esc(t.name)}</span>` : ''}${esc(m.source)}
          ${m.asOf ? `<span class="muted"> · ${esc(m.asOf)}</span>` : ''}
        </div>
        <div class="mat-body">${esc(m.body)}</div>
        ${m.why ? `<div class="mat-why"><b>为什么成立</b>${esc(m.why)}</div>` : ''}
        ${m.note ? `<div class="mat-why" style="border-left-color:var(--warn,#c80)"><b>待核说明</b>${esc(m.note)}</div>` : ''}
        <div class="mat-foot">
          <span class="tag">${esc(m.cat)}</span>
          ${pending ? `<span class="tag" style="color:var(--warn,#c80)">待核</span>` : ''}
          ${tagHtml(m.tags, 3)}
          <span class="grow"></span>
          <button class="btn btn-sm" data-mcopy="${esc(m.name)}">复制</button>
          <button class="btn btn-sm ${inLib ? 'btn-ghost' : 'btn-primary'}" data-muse="${esc(m.name)}" ${inLib ? 'disabled' : ''}>${inLib ? '已在素材库' : '带去生成'}</button>
        </div>
      </div>`;
    }).join('');
  }

  function renderWorkOptions() {
    if (!pWorkSel) return;
    pWorkSel.innerHTML = ['全部', ...PRESET_WORKS]
      .map(w => `<option value="${esc(w)}">${w === '全部' ? '全部来源' : esc(w)}</option>`)
      .join('');
    pWorkSel.value = pWork;
  }

  pWorkSel.addEventListener('change', () => {
    pWork = pWorkSel.value;
    renderPresetGrid();
  });

  pSearch.addEventListener('input', () => {
    pKeyword = pSearch.value;
    renderPresetGrid();
  });

  pGrid.addEventListener('click', async e => {
    const btn = e.target.closest('[data-adopt]');
    if (btn) {
      if (btn.disabled) return;
      const one = PRESET_MATERIALS.find(x => x.id === btn.dataset.adopt);
      if (!one) return;
      btn.disabled = true;
      await adopt([one], `「${one.name}」`);
      return;
    }
    // 点卡片其它地方 → 看全文
    const card = e.target.closest('[data-pid]');
    if (!card) return;
    const src = PRESET_MATERIALS.find(x => x.id === card.dataset.pid);
    if (src) openPreview(src);
  });

  btnAdoptAll.addEventListener('click', async () => {
    const list = searchPresets(pCat, pKeyword, pWork);
    await adopt(list, pCat === '全部' ? '整个现成素材库' : `「${pCat}」分类`);
  });

  grid.addEventListener('click', async e => {
    const card = e.target.closest('[data-id]');
    if (!card) return;
    const id = card.dataset.id;
    const mat = state.materials.find(m => m.id === id);
    if (!mat) return;

    if (e.target.closest('[data-act="del"]')) {
      const ok = await confirmDialog({ title: '删除素材', message: `「${mat.name}」会被删掉，不能撤销。`, confirmText: '删除', danger: true });
      if (!ok) return;
      await deleteMaterial(id);
      renderTabs();
      renderGrid();
      renderSeg();
      return;
    }
    if (e.target.closest('[data-act="restore"]')) {
      const ok = await confirmDialog({
        title: '还原成原版',
        message: `「${mat.name}」会变回内置的原始内容，你改的地方会被覆盖。`,
        confirmText: '还原'
      });
      if (!ok) return;
      const src = await restorePreset(id);
      renderTabs();
      renderGrid();
      renderSeg();
      toast(src ? '已还原成原版' : '内置库里找不到这一条了，没动它', src ? 'ok' : 'warn');
      return;
    }
    if (e.target.closest('[data-act="copy"]')) {
      copyText(mat.body || mat.name);
      return;
    }
    openEditor(mat);
  });

  $('#btnAdd', root).addEventListener('click', () => openEditor(null));
  $('#btnBatch', root).addEventListener('click', openBatch);

  // 闽派素材事件
  const mSearch = $('#mSearch', root);
  if (mSearch) mSearch.addEventListener('input', () => { mKeyword = mSearch.value; renderMinpaiGrid(); });
  const mGrid = $('#mGrid', root);
  if (mGrid) mGrid.addEventListener('click', async e => {
    // 「带去生成」：把闽派素材存进用户素材库，生成页的「引用素材」里就能勾选。
    // 关键：body 里必须带出处与时间点——AI 写进剧本的内容要能溯源，
    // 否则学生用完素材，作品里就查不到这段事实从哪来了。
    const useBtn = e.target.closest('[data-muse]');
    if (useBtn) {
      const one = MINPAI_MATERIALS.find(x => x.name === useBtn.dataset.muse);
      if (!one) return;
      const lines = [one.body, '', `为什么成立：${one.why}`];
      if (one.asOf) lines.push(`数据时间：${one.asOf}`);
      lines.push(`出处：${one.source}`);
      if (one.sourceUrl) lines.push(`链接：${one.sourceUrl}`);
      if (one.verify !== 'ok') {
        lines.push('', '⚠️ 这条尚未核实到权威出处，写作时不要当作事实引用。');
      }
      try {
        await saveMaterial({
          cat: one.cat,
          name: one.name,
          body: lines.join('\n'),
          tags: one.tags || [],
          source: one.source + (one.asOf ? `（${one.asOf}）` : ''),
          presetId: 'minpai:' + one.name
        });
        toast('已加入素材库——生成页「引用素材」里可以勾选', 'ok');
        renderMinpaiGrid();
      } catch (err) {
        toast('加入失败：' + (err.message || '未知错误'), 'warn');
      }
      return;
    }

    const btn = e.target.closest('[data-mcopy]');
    if (!btn) return;
    const one = MINPAI_MATERIALS.find(x => x.name === btn.dataset.mcopy);
    if (!one) return;
    // 复制时连出处一起带走——没有出处的素材就是编造
    const lines = [`【${one.name}】`, one.body, `为什么成立：${one.why}`];
    if (one.asOf) lines.push(`数据时间：${one.asOf}`);
    lines.push(`出处：${one.source}`);
    if (one.sourceUrl) lines.push(`链接：${one.sourceUrl}`);
    if (one.verify !== 'ok') lines.push('注意：这条尚未核实到权威出处，不要当事实引用。');
    try { await copyText(lines.join('\n')); toast('已复制（含出处）', 'ok'); }
    catch { toast('复制失败', 'warn'); }
  });

  renderSeg();
  renderTabs();
  renderGrid();
  renderWorkOptions();
  renderAllWords();
  // 闽派素材跟现成素材一样：切过去才渲染，不在初始化时把卡片塞进隐藏视图
  // （否则隐藏的卡片会占 DOM，拖慢首屏，也让「我的素材」这类按 .mat-card 计数的逻辑出错）

  return { unmount() {} };
}
