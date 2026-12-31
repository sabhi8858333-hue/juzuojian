/**
 * 应用启动（v54 按需路由懒加载 + 多模型/离线规则一键快切）。
 */
import { boot, state, saveSettings, cleanKey, autoSnapshot } from './store.js';
import { register, start, afterRender, navigate } from './router.js';
import { $, $$, esc, toast, openModal } from './ui.js';
import { aiStatus } from './ai.js';
import { AI_ENGINES, engineOf } from './ai-offline.js';
import { trackSession } from './usage-telemetry.js';
import { maybeShowWelcome, openGuide } from './welcome.js';
import { maybeShowPageGuide } from './guide.js';
import { setupInstallPrompt, setupServiceWorker } from './pwa.js';
import { injectBoundaryBanner } from './boundary-banner.js';

// v54 性能优化：全部视图改为按需动态 import()，首屏打开 #/home 不再急切加载数十个非首屏大文件
const VIEWS = {
  home: () => import('./views/home.js'),
  learn: () => import('./views/learn.js'),
  create: () => import('./views/create.js'),
  teacher: () => import('./views/teacher.js'),
  declare: () => import('./views/declare.js'),
  assets: () => import('./views/assets.js'),
  feedback: () => import('./views/feedback.js'),
  mission: () => import('./views/mission.js'),
  settings: () => import('./views/settings.js'),
  edu: () => import('./views/edu.js'),
  assignment: () => import('./views/assignment.js')
};

function refreshAI() {
  const pill = $('#aiPill');
  if (!pill) return;
  const s = aiStatus();
  pill.className = 'pill ' + s.key;
  pill.querySelector('.pill-text').textContent = s.label;
}

function applyTypography() {
  document.documentElement.style.setProperty('--ms-size', (state.settings.manuscriptSize || 16) + 'px');
}

/** 顶栏 AI 药丸点击：不离开当前写作页即可一键切换模型或「纯离线规则模式」 */
function openQuickEngineModal() {
  const s = state.settings;
  const curId = s.offlineOnly ? 'offline' : (s.engine || 'glm');
  const keys = Object.assign({}, s.keys || {});
  if (!keys.glm && cleanKey(s.apiKey)) keys.glm = cleanKey(s.apiKey);

  const m = openModal({
    title: '切换 AI 引擎 / 离线规则模式',
    width: 560,
    body: `
      <div class="small muted" style="margin-bottom:10px;line-height:1.75">
        各引擎 Key 独立保存在本机浏览器。没填 Key 或断网时可切到<b>纯离线规则模式</b>，润色建议与拆镜头照常可用。
      </div>
      <div id="quickEngineList">
        ${AI_ENGINES.map(e => {
          const active = e.id === curId;
          const hasK = e.id === 'offline' || e.id === 'ollama' || !!(keys[e.id] && keys[e.id].trim());
          return `<button type="button" class="quick-eng-item ${active ? 'is-on' : ''}" data-qeng="${esc(e.id)}">
            <div class="row-between" style="width:100%;gap:8px">
              <b>${esc(e.name)}</b>
              <span class="small ${active ? '' : 'muted'}">${active ? '当前使用 ✓' : (e.id === 'offline' ? '零联网即用' : (hasK ? '已存 Key' : '可走免费通道/待填 Key'))}</span>
            </div>
            <div class="small muted" style="margin-top:3px;text-align:left">${esc(e.keyHint)}</div>
          </button>`;
        }).join('')}
      </div>`,
    footer: `<button class="btn btn-sm" id="btnGoFullSettings">打开完整设置页（填 Key / 体检）</button>
             <button class="btn btn-sm btn-primary" data-close>关闭</button>`
  });

  const box = m.el || document;
  $$('[data-qeng]', box).forEach(btn => {
    btn.onclick = async () => {
      const nextId = btn.dataset.qeng;
      if (nextId === 'offline') {
        await saveSettings({ offlineOnly: true, engine: 'offline' });
        toast('已切换为纯离线规则模式（零联网，本地润色与分镜即点即出）', 'ok');
      } else {
        const eng = engineOf(nextId);
        const nextKey = keys[nextId] || '';
        await saveSettings({
          offlineOnly: false,
          engine: nextId,
          keys,
          apiKey: nextKey,
          model: eng.defaultModel
        });
        toast('已切换到 ' + eng.name, 'ok');
      }
      document.dispatchEvent(new CustomEvent('ai:changed'));
      m.close?.();
    };
  });

  const goSet = $('#btnGoFullSettings', box);
  if (goSet) {
    goSet.onclick = () => {
      m.close?.();
      navigate('settings');
    };
  }
}

async function main() {
  const root = $('#view');
  root.innerHTML = `<div class="empty"><div class="empty-t">正在打开本地资料…</div></div>`;

  try {
    await boot();
  } catch (e) {
    root.innerHTML = `<div class="notice">本地数据库打不开：${String(e.message || e)}<br>请用 Chrome 或 Edge 打开，并确认没有开启"无痕模式"。</div>`;
    return;
  }

  try { trackSession(); } catch { /* ignore */ }
  applyTypography();
  register(VIEWS);

  afterRender(() => {
    refreshAI();
    try { injectBoundaryBanner($('#view')); } catch { /* 横幅失败不影响页面 */ }
    try { maybeShowPageGuide(); } catch { /* 引导失败不影响页面 */ }
  });
  refreshAI();

  autoSnapshot().catch(() => {});
  await maybeShowWelcome();

  $('#aiPill').addEventListener('click', openQuickEngineModal);
  $('#helpPill').addEventListener('click', openGuide);

  /* 手机上的抽屉导航 */
  const appEl = document.querySelector('.app');
  const menuBtn = $('#menuBtn');
  const setMenu = open => {
    appEl.classList.toggle('menu-open', open);
    if (menuBtn) menuBtn.setAttribute('aria-expanded', String(open));
  };
  if (menuBtn) menuBtn.addEventListener('click', () => setMenu(!appEl.classList.contains('menu-open')));
  const backdrop = $('#menuBackdrop');
  if (backdrop) backdrop.addEventListener('click', () => setMenu(false));
  document.addEventListener('click', e => { if (e.target.closest('.nav-item')) setMenu(false); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') setMenu(false); });

  setupInstallPrompt();
  setupServiceWorker();

  document.addEventListener('keydown', e => {
    if (!(e.ctrlKey || e.metaKey)) return;
    if (String(e.key).toLowerCase() !== 's') return;
    e.preventDefault();
    const btn = document.querySelector('#view [data-save]:not([disabled])');
    if (btn) btn.click();
  });

  window.addEventListener('online', refreshAI);
  window.addEventListener('offline', () => { refreshAI(); toast('网络断开了，会自动走本地离线规则引擎', 'warn'); });
  document.addEventListener('ai:changed', () => { refreshAI(); applyTypography(); });
  document.addEventListener('settings:typography', applyTypography);

  window.addEventListener('error', e => {
    console.error(e.error || e.message);
  });
  window.addEventListener('unhandledrejection', e => {
    console.error('未处理的异步错误', e.reason);
  });

  start();
}

main();
