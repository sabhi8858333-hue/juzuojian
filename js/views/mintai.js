/**
 * 闽台库视图 —— 文化知识层的展示页（挂在「素材」入口第三个 tab）。
 *
 * 与素材库（library.js）的分工：素材库给"可引用的创作素材"，
 * 这里给"带出处的文化事实"。学生写错文化细节之前，先来这里查；
 * 老师讲戏、评委查证用的也是同一套出处。
 *
 * 设计约束：只读检索，不写数据库——知识库是公共层，不是个人资产。
 */
import { MINTAI_DOMAINS, searchMintai, MINTAI_COUNT } from '../mintai-kb.js';
import { esc, $, $$ } from '../ui.js';

export const TITLE = '闽台库';
export const SUBTITLE = '剧种·非遗·方言·地标·民俗·工艺——写错文化细节之前，先来查这一页';

let domain = '全部';
let keyword = '';

const VERIFY_BADGE = {
  '已核验': '<span class="badge" style="background:#e7f2ea;color:#2f6e4a">已核验</span>',
  '通识可查': '<span class="badge" style="background:#f2ecd7;color:#7a5a2f">通识可查·引用前复核</span>'
};

function cardHtml(it) {
  const facts = (it.facts || []).map(f => `<li>${esc(f)}</li>`).join('');
  const creative = (it.creative || []).map(c => `<li>${esc(c)}</li>`).join('');
  const taboo = (it.taboo || []).map(t => `<li>${esc(t)}</li>`).join('');
  const sources = (it.sources || []).map(s =>
    `<li>${s.u ? `<a href="${esc(s.u)}" target="_blank" rel="noopener">${esc(s.t)}</a>` : esc(s.t)}</li>`).join('');
  return `
    <article class="card" style="padding:16px 18px">
      <div class="row" style="gap:8px;align-items:baseline;flex-wrap:wrap">
        <b style="font-size:16px">${esc(it.name)}</b>
        ${it.aka ? `<span class="small muted">又名 ${esc(it.aka)}</span>` : ''}
        <span style="margin-left:auto">${VERIFY_BADGE[it.verify] || ''}</span>
      </div>
      <p style="margin:8px 0 6px">${esc(it.one)}</p>
      <div class="two-col" style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
        <div>
          <div class="small muted" style="margin-bottom:4px">硬事实</div>
          <ul style="margin:0;padding-left:18px;line-height:1.8">${facts}</ul>
        </div>
        <div>
          <div class="small muted" style="margin-bottom:4px">创作可用点</div>
          <ul style="margin:0;padding-left:18px;line-height:1.8;color:#2f6e4a">${creative}</ul>
        </div>
      </div>
      ${taboo ? `<p class="small" style="margin:10px 0 0;color:#a8432f"><b>别写错：</b></p><ul class="small" style="margin:4px 0 0;padding-left:18px;line-height:1.7;color:#a8432f">${taboo}</ul>` : ''}
      <div class="small muted" style="margin-top:10px">出处：${sources ? `<ul style="display:inline;margin:0;padding-left:16px">${sources}</ul>` : '—'}</div>
    </article>`;
}

export function mount(root) {
  // 从档案页「闽台题材包」点进来时，带着关键词直接搜
  try {
    const kw = sessionStorage.getItem('mintai:keyword');
    if (kw) { keyword = kw; domain = '全部'; sessionStorage.removeItem('mintai:keyword'); }
  } catch { /* 读不到就按空处理 */ }
  renderShell();
  bindEvents();
  renderList();

  function renderShell() {
    root.innerHTML = `
      <div class="seg" id="mtSeg">
        <button class="seg-btn ${domain === '全部' ? 'on' : ''}" data-d="全部">全部 <span class="badge">${MINTAI_COUNT}</span></button>
        ${MINTAI_DOMAINS.slice().sort((a, b) => a.order - b.order).map(d =>
          `<button class="seg-btn ${domain === d.id ? 'on' : ''}" data-d="${esc(d.id)}" title="${esc(d.desc)}">${esc(d.name)}</button>`).join('')}
      </div>
      <div class="row" style="margin:10px 0;gap:8px">
        <input id="mtSearch" class="input" style="flex:1;min-width:200px"
               placeholder="搜文化点：歌仔戏 / 簪花 / 土楼 / 妈祖 / 拗九…（可搜创作点与禁忌）" value="${esc(keyword)}">
        <span class="small muted" id="mtCount"></span>
      </div>
      <div id="mtList" style="display:grid;gap:12px"></div>`;
  }

  function bindEvents() {
    $$('#mtSeg .seg-btn').forEach(b => b.onclick = () => {
      domain = b.dataset.d;
      $$('#mtSeg .seg-btn').forEach(x => x.classList.toggle('on', x === b));
      renderList();
    });
    $('#mtSearch').addEventListener('input', e => { keyword = e.target.value; renderList(); });
  }

  function renderList() {
    const items = searchMintai(keyword, domain);
    const el = $('#mtList');
    $('#mtCount').textContent = `${items.length} 条 · 关键词`;
    el.innerHTML = items.length
      ? items.map(cardHtml).join('')
      : `<div class="empty"><div class="empty-t">没有匹配的文化条目。换个词，或到「反馈」里说该补什么。</div></div>`;
    if (keyword.trim()) ragBoost(items, keyword.trim());
  }

  /**
   * 语义检索增强（可选层）：本机 server.js 起着且 Ollama 在线时，
   * 用向量召回把最相关的条目提到最前；任何一步失败都静默退回关键词结果——
   * 线上沙箱没有 Ollama，这里天然降级，不报错不打扰。
   */
  async function ragBoost(items, kw) {
    let mode = '关键词';
    let ordered = items;
    try {
      const r = await fetch('/api/rag/query?q=' + encodeURIComponent(kw));
      const j = await r.json();
      if (j && j.ok && Array.isArray(j.hits)) {
        const ranked = j.hits.map(h => String(h.title || '').replace(/^闽台库·/, '')).filter(Boolean);
        const hit = items.filter(it => ranked.includes(it.name));
        if (hit.length) {
          ordered = [...hit, ...items.filter(it => !hit.includes(it))];
          mode = '语义';
        }
      }
    } catch { /* 静态托管或服务不在：保持关键词结果 */ }
    const el = $('#mtList');
    const count = $('#mtCount');
    if (!el || !count) return;
    count.textContent = `${ordered.length} 条 · ${mode}`;
    el.innerHTML = ordered.length
      ? ordered.map(cardHtml).join('')
      : `<div class="empty"><div class="empty-t">没有匹配的文化条目。换个词，或到「反馈」里说该补什么。</div></div>`;
  }

  return {
    unmount() {
      const s = $('#mtSearch');
      if (s) s.removeEventListener('input', renderList);
    }
  };
}
