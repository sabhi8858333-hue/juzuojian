/**
 * 一个入口下挂几个 tab。
 *
 * 合并入口最容易走成的弯路是"把几个页面的代码揉成一个巨文件"。
 * 这里反过来：子页面一行不改，只换一个容器挂进去，
 * 由这层负责 tab 条、当前 tab、以及卸载时通知子页面收尾。
 */
import { esc } from './ui.js';

/**
 * @param {HTMLElement} root 路由给的根节点
 * @param {object} opts { base, tabs:[{id,label,view}], tab, note }
 */
export function mountHub(root, opts) {
  const { base, tabs, tab, note, extra, pipe } = opts;
  const current = tabs.find(t => t.id === tab) || tabs[0];

  root.innerHTML = `
    <div class="hub">
      ${pipe || ''}
      <div class="hub-bar">
        <div class="hub-tabs" role="tablist">
          ${tabs.map(t => `
            <a class="hub-tab${t.id === current.id ? ' on' : ''}" role="tab"
               aria-selected="${t.id === current.id}" data-tab="${esc(t.id)}"
               href="#/${esc(base)}/${esc(t.id)}">${esc(t.label)}</a>`).join('')}
        </div>
        ${extra ? `<div class="hub-extra">${extra}</div>` : ''}
      </div>
      ${note ? `<div class="hub-note">${note}</div>` : ''}
      <div class="hub-body" id="hubBody"></div>
    </div>`;

  const body = root.querySelector('#hubBody');
  let inst = null;
  try {
    inst = current.view.mount(body) || null;
  } catch (e) {
    console.error(e);
    body.innerHTML = `<div class="notice">这一页加载出错：${esc(String((e && e.message) || e))}</div>`;
  }

  return {
    body,
    unmount() {
      try { if (inst && typeof inst.unmount === 'function') inst.unmount(); } catch (e) { console.warn(e); }
    }
  };
}
