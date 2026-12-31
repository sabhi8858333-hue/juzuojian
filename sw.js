/**
 * 离线外壳（v54 纯净预缓存版）。
 *
 * 移除了全部已归档下线的旧分支路径，避免 install 预缓存出现 404；
 * 仅预缓存现行编导实践主线与离线规则引擎所需的核心静态资源。
 */
const CACHE_VERSION = 'studio-v54'; // 2026-12-30：按需路由懒加载、强离线规则润色与分镜、标准剧本编辑、教师班级学情看板、匿名试用采集

const SHELL = [
  './index.html',
  './',
  './manifest.webmanifest',
  './styles/app.css',
  './styles/minpai.css',
  './styles/mintai.css',
  './styles/mobile.css',
  './assets/minpai-tile.svg',
  './js/app.js',
  './js/router.js',
  './js/store.js',
  './js/db.js',
  './js/ui.js',
  './js/pwa.js',
  './js/welcome.js',
  './js/guide.js',
  './js/about.js',
  './js/boundary-banner.js',
  './js/ai.js',
  './js/ai-ledger.js',
  './js/ai-offline.js',
  './js/offline.js',
  './js/storyboard.js',
  './js/shotlist.js',
  './js/shot-recipes.js',
  './js/mintai-kb.js',
  './js/course-resources.js',
  './js/creation-task.js',
  './js/process-trace.js',
  './js/export-package.js',
  './js/submission.js',
  './js/script-radar.js',
  './js/script-editor.js',
  './js/version-diff.js',
  './js/teacher-analytics.js',
  './js/usage-telemetry.js',
  './js/demo-case.js',
  './js/metrics.js',
  './js/publish-log.js',
  './js/views/home.js',
  './js/views/learn.js',
  './js/views/create.js',
  './js/views/teacher.js',
  './js/views/declare.js',
  './js/views/feedback.js',
  './js/views/settings.js',
  './js/views/mission.js',
  './js/views/assets.js'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_VERSION)
      .then(c => c.addAll(SHELL))
      .catch(e => console.warn('[SW] 预缓存失败，靠运行时补救', e))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE_VERSION).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;

  let url;
  try { url = new URL(req.url); } catch { return; }
  if (url.origin !== location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/.cloud/')) return;
  if (url.pathname === '/healthz' || url.pathname === '/__studio') return;

  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const res = await fetch(req);
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE_VERSION).then(c => c.put(req, copy)).catch(() => {});
        }
        return res;
      } catch {
        const cached = (await caches.match(req)) || (await caches.match('./index.html'));
        if (cached) return cached;
        return new Response('offline', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
      }
    })());
    return;
  }

  event.respondWith((async () => {
    const cached = await caches.match(req);
    const update = fetch(req).then(res => {
      if (res && res.ok) {
        const copy = res.clone();
        caches.open(CACHE_VERSION).then(c => c.put(req, copy)).catch(() => {});
      }
      return res;
    }).catch(() => null);
    if (cached) { update.catch(() => {}); return cached; }
    try {
      const res = await update;
      if (res && res.ok) return res;
      const fallback = await caches.match('./index.html');
      return fallback || Response.error();
    } catch {
      return new Response('offline', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    }
  })());
});
