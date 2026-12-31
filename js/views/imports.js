/**
 * 材料导入。
 *
 * 定位：把外部东西变成剧本创作的起点。
 * 支持图片（模型多模态识别）、txt/md/docx/pdf（本地解析后交给模型提炼）、
 * 文件夹批量导入。三类结果各有明确去向：
 *   比赛规则 → 一键设为比赛预设，跳生成页
 *   故事种子 → 一键填入生成设定，跳生成页
 *   可拍素材 → 一键存入素材库，续写时能引用
 */
import {
  state, saveImport, updateImport, deleteImport, sortedImports,
  setMeta, saveMaterial, unitLabel, clearImports
} from '../store.js';
import { esc, $, toast, debounce, fmtDate, relTime, download, confirmDialog } from '../ui.js';
import { navigate } from '../router.js';
import { identifyMaterial, extractFileText, readImageFile, shrinkImage, contestToPreset, buildBrief, KIND_LABEL, KIND_ICON } from '../importer.js';

export const TITLE = '材料导入';
export const SUBTITLE = '把比赛规则、图片、文档、文件夹变成创作的起点';

const ACCEPT = '.png,.jpg,.jpeg,.webp,.gif,.bmp,.txt,.md,.markdown,.json,.csv,.docx,.pdf';

export function mount(root) {
  root.innerHTML = `
    <div class="imp-grid">
      <div class="imp-main">

        <div class="drop" id="drop">
          <div class="drop-mark">＋</div>
          <div class="drop-t">把东西拖到这里</div>
          <div class="drop-s">图片 / txt / md / docx / pdf，或者一整个文件夹</div>
          <div class="drop-btns">
            <button class="btn btn-primary" id="btnPick">选择文件</button>
            <button class="btn" id="btnPickDir">选择文件夹</button>
          </div>
          <input type="file" id="fileInput" multiple accept="${ACCEPT}" hidden>
          <input type="file" id="dirInput" webkitdirectory directory multiple hidden>
        </div>

        <div class="imp-note">
          <strong>能识别什么</strong>：图片和文档会交给模型读一遍——比赛海报能抽出时长和题材限制，
          故事片段能拆出主角想要的和他真正需要的，具体的场景道具台词能直接变成素材。
          <br>
          <strong>隐私</strong>：只有你点"识别"时，选中的那一个文件内容才会发给模型服务商；
          原文件本身不上传，识别结果只存在这台电脑上。
        </div>

        <div class="imp-list-head">
          <span class="card-t">已导入的材料</span>
          <span class="small muted" id="impCount"></span>
          <span class="grow"></span>
          <button class="btn btn-sm" id="impClear" hidden title="把导入记录全部清掉（不会动已经存进素材库的材料）">全部清除</button>
        </div>
        <div class="imp-list" id="impList"></div>
      </div>

      <aside class="imp-side" id="impSide"></aside>
    </div>
  `;

  const drop = $('#drop', root);
  const fileInput = $('#fileInput', root);
  const dirInput = $('#dirInput', root);
  const list = $('#impList', root);
  const side = $('#impSide', root);
  let busy = false;

  /* ---------- 拖拽 ---------- */
  ['dragenter', 'dragover'].forEach(ev =>
    drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); }));
  ['dragleave', 'drop'].forEach(ev =>
    drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('over'); }));
  drop.addEventListener('drop', e => {
    const files = [...(e.dataTransfer.files || [])];
    if (files.length) handleFiles(files);
  });

  $('#btnPick', root).addEventListener('click', () => fileInput.click());
  $('#btnPickDir', root).addEventListener('click', () => dirInput.click());
  fileInput.addEventListener('change', () => { handleFiles([...fileInput.files]); fileInput.value = ''; });
  dirInput.addEventListener('change', () => { handleFiles([...dirInput.files]); dirInput.value = ''; });

  /* ---------- 主流程 ---------- */
  async function handleFiles(files) {
    if (busy) return;
    const usable = files.filter(f => f.size > 0);
    if (!usable.length) { toast('没拿到文件', 'warn'); return; }

    busy = true;
    let okCount = 0;
    for (const file of usable) {
      try {
        await handleOne(file);
        okCount++;
      } catch (e) {
        toast(`${file.name}：${e.message || '失败了'}`, 'err');
      }
    }
    busy = false;
    renderList();
    if (okCount) toast(`处理完 ${okCount} 个文件`, 'ok');
  }

  async function handleOne(file) {
    const name = file.name || '未命名';
    const isImage = /^image\//.test(file.type) || /\.(png|jpe?g|webp|gif|bmp)$/i.test(name);

    if (isImage) {
      let img = await readImageFile(file);
      img = await shrinkImage(img);
      const result = await identifyMaterial({ name, image: img });
      const row = await saveImport({
        name, kind: result.kind, source: 'image',
        size: img.size, fields: result.fields, raw: result.raw, savedAs: null
      });
      select(row.id);
      return;
    }

    const text = await extractFileText(file);
    if (!text.trim()) throw new Error('文件里没有文字');
    const result = await identifyMaterial({ name, text });
    const row = await saveImport({
      name, kind: result.kind, source: name.toLowerCase().endsWith('.pdf') ? 'pdf' : 'doc',
      size: file.size, fields: result.fields, raw: result.raw, savedAs: null, text: text.slice(0, 4000)
    });
    select(row.id);
  }

  /* ---------- 列表 ---------- */
  let selectedId = null;

  function select(id) {
    selectedId = id;
    renderList();
    renderSide();
  }

  function renderList() {
    const rows = sortedImports();
    $('#impCount', root).textContent = rows.length ? `${rows.length} 条` : '';
    // 一条条删太慢：材料是一次性的，清空应该也是一个按钮的事
    const clearBtn = $('#impClear', root);
    if (clearBtn) clearBtn.hidden = !rows.length;
    if (!rows.length) {
      list.innerHTML = `<div class="empty"><div class="empty-t">还没有导入过东西</div>
        <div class="empty-d">拖一张比赛海报、一份规则文档，或者一个装满参考材料的文件夹进来</div></div>`;
      return;
    }
    list.innerHTML = rows.map(r => `
      <div class="imp-item ${r.id === selectedId ? 'on' : ''}" data-id="${r.id}">
        <span class="imp-ico k-${r.kind}">${KIND_ICON[r.kind] || '?'}</span>
        <div class="grow" style="min-width:0">
          <div class="imp-name">${esc(r.name)}</div>
          <div class="imp-meta">${KIND_LABEL[r.kind] || '待分类'} · ${relTime(r.createdAt)}${r.savedAs ? ' · 已用' : ''}</div>
        </div>
        <button class="btn-icon" data-del="${r.id}" title="删除">✕</button>
      </div>`).join('');
  }

  list.addEventListener('click', async e => {
    const del = e.target.closest('[data-del]');
    if (del) {
      const id = del.dataset.del;
      if (selectedId === id) { selectedId = null; renderSide(); }
      await deleteImport(id);
      renderList();
      toast('已删除', 'ok');
      return;
    }
    const item = e.target.closest('[data-id]');
    if (item) select(item.dataset.id);
  });

  $('#impClear', root).addEventListener('click', async () => {
    const rows = sortedImports();
    if (!rows.length) return;
    const ok = await confirmDialog({
      title: '清空导入记录',
      message: `${rows.length} 条导入记录会被清掉，不能撤销。\n\n`
        + '已经「存进素材库」的材料不受影响——它们归素材库管。',
      confirmText: '全部清除',
      danger: true
    });
    if (!ok) return;
    await clearImports();
    selectedId = null;
    renderList();
    renderSide();
    toast('导入记录已清空', 'ok');
  });

  /* ---------- 详情与操作 ---------- */
  function renderSide() {
    const r = state.imports.find(x => x.id === selectedId);
    if (!r) {
      side.innerHTML = `<div class="empty"><div class="empty-t">选一条材料看详情</div></div>`;
      return;
    }
    const f = r.fields || {};
    const rows = [];

    if (r.kind === 'contest') {
      rows.push(kv('比赛名称', f.name));
      rows.push(kv('题材或主题', f.theme));
      rows.push(kv('时长要求', f.minutes ? `${f.minutes} 分钟` : ''));
      rows.push(kv('建议场数', f.count || ''));
      rows.push(kv('硬性限制', f.limits));
      rows.push(kv('评委看重点', f.judges));
    } else if (r.kind === 'story') {
      rows.push(kv('一句话故事', f.logline));
      rows.push(kv('主角（want｜need｜误念）', f.characters));
      rows.push(kv('核心冲突', f.conflict));
      rows.push(kv('建议风格', f.style));
    } else if (r.kind === 'material') {
      rows.push(kv('素材类别', f.cat));
      rows.push(kv('名称', f.name));
      rows.push(kv('内容', f.body));
      rows.push(kv('标签', (f.tags || []).join('、')));
    } else {
      rows.push(`<div class="side-row"><div class="side-k">模型没看懂这条</div>
        <div class="side-v">下面是它读到的原文，你可以手动判断：</div>
        <pre class="side-raw">${esc(f.note || r.raw || '（空）')}</pre></div>`);
    }

    const acts = [];
    if (r.kind === 'contest') {
      acts.push(`<button class="btn btn-primary" data-act="preset">按这个比赛设定去创作</button>`);
    } else if (r.kind === 'story') {
      acts.push(`<button class="btn btn-primary" data-act="seed">用这个故事开头写</button>`);
    } else if (r.kind === 'material') {
      acts.push(`<button class="btn btn-primary" data-act="material" ${r.savedAs ? 'disabled' : ''}>${r.savedAs ? '已存入素材库' : '存入素材库'}</button>`);
      // 之前这一类只能进素材库，想直接用还得自己去生成页勾，
      // 等于"导进来却用不上"。补一个直接带过去的入口。
      acts.push(`<button class="btn" data-act="matseed">带去生成页</button>`);
    }

    // 点完去哪儿，写清楚。用户说"流程不顺，不知道下一步做什么"，
    // 就是因为按钮点完黑屏跳走，没告诉你接下来该看哪。
    const NEXT_HINT = {
      contest: '点完跳到「剧本生成」：时长、题材、硬性限制都已带上，直接生成大纲就行',
      story: '点完跳到「剧本生成」：一句话故事、人物、冲突都已填好，检查一下就能生成',
      material: '「带去生成页」会把它写成材料要求，生成时照着这个质感写；「存入素材库」则进素材库，生成页的「引用素材」里能勾选'
    };
    const nextHint = NEXT_HINT[r.kind] || '';

    side.innerHTML = `
      <div class="side-head">
        <span class="imp-ico k-${r.kind}">${KIND_ICON[r.kind] || '?'}</span>
        <div style="min-width:0">
          <div class="side-t">${esc(r.name)}</div>
          <div class="side-m">${KIND_LABEL[r.kind] || '待分类'} · ${fmtDate(r.createdAt)}</div>
        </div>
      </div>
      <div class="side-rows">${rows.join('')}</div>
      ${nextHint ? `<div class="side-next">${esc(nextHint)}</div>` : ''}
      ${acts.length ? `<div class="side-acts">${acts.join('')}</div>` : ''}
      <details class="side-raw-wrap">
        <summary>看模型读到的原文</summary>
        <pre class="side-raw">${esc(r.raw || '（空）')}</pre>
      </details>
    `;
  }

  function kv(k, v) {
    if (!v) return '';
    return `<div class="side-row"><div class="side-k">${esc(k)}</div><div class="side-v">${esc(v)}</div></div>`;
  }

  side.addEventListener('click', async e => {
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const r = state.imports.find(x => x.id === selectedId);
    if (!r) return;
    const act = btn.dataset.act;
    const f = r.fields || {};

    if (act === 'preset') {
      const preset = contestToPreset(f);
      await setMeta('genSeed', {
        preset,
        logline: f.theme || '',
        // 关键：把比赛名称/时长/硬性限制/评委看点整段带过去，
        // 只传 type 和 count 等于把材料扔了
        brief: buildBrief(r),
        sourceName: r.name,
        note: `来自材料「${r.name}」`
      });
      navigate('generate');
      toast('已把比赛要求带进生成页', 'ok');
      return;
    }

    if (act === 'seed') {
      await setMeta('genSeed', {
        logline: f.logline || '',
        characters: f.characters || '',
        conflict: f.conflict || '',
        style: f.style || '',
        brief: buildBrief(r),
        sourceName: r.name,
        note: `来自材料「${r.name}」`
      });
      navigate('generate');
      toast('故事和原文都带到生成页了', 'ok');
      return;
    }

    if (act === 'matseed') {
      await setMeta('genSeed', {
        brief: buildBrief(r),
        sourceName: r.name,
        note: `来自材料「${r.name}」`
      });
      navigate('generate');
      toast('素材已作为材料要求带进生成页，生成时会照着它的质感写', 'ok');
      return;
    }

    if (act === 'material') {
      await saveMaterial({
        cat: f.cat || '桥段',
        name: f.name || r.name,
        body: f.body || '',
        tags: f.tags || []
      });
      await updateImport(r.id, { savedAs: 'material' });
      renderList();
      renderSide();
      toast('已存入素材库，续写时能引用', 'ok');
    }
  });

  renderList();
  renderSide();
}
