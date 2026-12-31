/**
 * 极简路由：hash 驱动，支持按需动态懒加载（() => import(...)）与直接模块注册。
 *
 * 旧地址（#/convert、#/film…）不删，进来先换成新地址再渲染：
 * 发出去的链接、别人的收藏，不能因为重构就失效。
 */
import { $, $$ } from './ui.js';
import { trackEvent } from './usage-telemetry.js';

let VIEWS = {};
const loadedViews = new Map();
let currentName = '';
let currentTab = '';
let currentView = null;
let onAfterRender = null;
let renderSeq = 0;

/** 旧地址 → 新地址。合并入口时这些都得留着，否则外面存的链接会 404 */
export const LEGACY = {
  generate: 'create', continue: 'create', polish: 'create', read: 'create',
  write: 'create', convert: 'create', film: 'create', shots: 'create',
  desk: 'create', placement: 'create', direction: 'learn', archive: 'create',
  sim: 'create', stage: 'create', practice: 'create', growth: 'learn',
  branch: 'home', onboard: 'home',
  library: 'assets/library', imports: 'assets/imports'
};

export function pathFor(route) {
  const raw = String(route || '').replace(/^#?\/*/, '').trim();
  if (!raw) return 'home';
  return LEGACY[raw] || LEGACY[raw.split('/')[0]] || raw;
}

export function register(map) {
  VIEWS = map || {};
  loadedViews.clear();
}

export function afterRender(fn) {
  onAfterRender = fn;
}

async function resolveView(name) {
  const key = VIEWS[name] ? name : 'home';
  if (loadedViews.has(key)) return { key, view: loadedViews.get(key) };
  const entry = VIEWS[key];
  if (!entry) return { key: 'home', view: null };
  const mod = typeof entry === 'function' ? await entry() : entry;
  loadedViews.set(key, mod);
  return { key, view: mod };
}

/** 供测试与诊断查看当前已加载到内存的视图名列表 */
export function loadedViewNames() {
  return [...loadedViews.keys()];
}

/** 跳到某个功能。旧名字也收，统一翻成新地址 */
export function navigate(route) {
  const target = pathFor(route);
  const name = target.split('/')[0];
  const full = VIEWS[name] ? target : 'home';
  if (location.hash === '#/' + full) render();
  else location.hash = '#/' + full;
}

function parseHash() {
  const raw = location.hash.replace(/^#\/?/, '').split('?')[0];
  return raw || 'home';
}

function splitPath(raw) {
  const [name, tab = ''] = String(raw).split('/');
  return { name: name || 'home', tab };
}

function titleOf(view, tab) {
  if (view && typeof view.titleFor === 'function') {
    const t = view.titleFor(tab);
    if (t) return t;
  }
  return (view && view.TITLE) || '';
}

function subOf(view, tab) {
  if (view && typeof view.subtitleFor === 'function') {
    const t = view.subtitleFor(tab);
    if (t) return t;
  }
  return (view && view.SUBTITLE) || '';
}

async function render() {
  const raw = parseHash();
  const head = raw.split('/')[0];
  const mapped = LEGACY[raw] || (VIEWS[head] ? null : LEGACY[head]);
  if (mapped) {
    try { sessionStorage.setItem('route:migrated', raw); } catch { /* 忽略 */ }
    location.replace('#/' + mapped);
    return;
  }

  const seq = ++renderSeq;
  const { name, tab } = splitPath(raw);
  const root = $('#view');

  let key = 'home';
  let view = null;
  try {
    const resolved = await resolveView(name);
    if (seq !== renderSeq) return; // 已有更新的路由跳转，丢弃旧结果
    key = resolved.key;
    view = resolved.view;
  } catch (e) {
    if (seq !== renderSeq) return;
    console.error(e);
    if (root) root.innerHTML = `<div class="notice">模块按需加载失败：${String((e && e.message) || e)}</div>`;
    return;
  }

  currentName = key;
  currentTab = VIEWS[name] ? tab : '';
  window.__STUDIO_PAGE__ = currentName;

  if (currentView && typeof currentView.unmount === 'function') {
    try { currentView.unmount(); } catch (e) { console.warn('unmount failed', e); }
  }

  root.innerHTML = '';
  root.scrollTop = 0;
  delete root.dataset.busy;

  const title = titleOf(view, currentTab);
  document.getElementById('topTitle').textContent = title;
  document.getElementById('topSub').textContent = subOf(view, currentTab);
  $$('.nav-item').forEach(a => a.classList.toggle('active', a.dataset.route === currentName));
  document.title = (title ? title + ' · ' : '') + '剧作间';

  try { trackEvent('page:' + currentName); } catch { /* ignore */ }

  try {
    const mounted = view ? await view.mount(root, { tab: currentTab }) : null;
    if (seq !== renderSeq) return;
    currentView = mounted || {};
  } catch (e) {
    console.error(e);
    root.innerHTML = `<div class="notice">页面加载出错：${String((e && e.message) || e)}</div>`;
    currentView = {};
  }

  if (seq === renderSeq && onAfterRender) onAfterRender();
}

export function start() {
  window.addEventListener('hashchange', render);
  if (!location.hash) location.hash = '#/home';
  else render();
}
