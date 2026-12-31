/**
 * 把网页装成 App：PWA 的安装入口与离线外壳。
 *
 * 不依赖任何商店：iPhone 用 Safari「添加到主屏幕」，安卓用 Chrome「安装应用」。
 * Service Worker 只缓存前端外壳；/api 与云服务请求一律不碰。
 */

let deferredPrompt = null;
let installedFlag = false;

export function isStandalone() {
  return (window.matchMedia && matchMedia('(display-mode: standalone)').matches)
    || window.navigator.standalone === true;
}

export function platform() {
  const ua = navigator.userAgent || '';
  if (/iPhone|iPad|iPod/i.test(ua)) return 'ios';
  if (/Android/i.test(ua)) return 'android';
  return 'desktop';
}

export function canInstall() {
  return !!deferredPrompt && !isStandalone();
}

export function setupInstallPrompt() {
  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault();
    deferredPrompt = e;
    document.dispatchEvent(new CustomEvent('pwa:installable'));
  });
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    installedFlag = true;
    document.dispatchEvent(new CustomEvent('pwa:installed'));
  });
}

/** 弹出系统安装框；没有 prompt 时返回 'unavailable'，由界面给出手动步骤 */
export async function promptInstall() {
  if (!deferredPrompt) return 'unavailable';
  deferredPrompt.prompt();
  const { outcome } = await deferredPrompt.userChoice;
  deferredPrompt = null;
  return outcome; // 'accepted' | 'dismissed'
}

export function setupServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  const okProto = location.protocol === 'https:' || ['localhost', '127.0.0.1'].includes(location.hostname);
  if (!okProto) return;
  const register = () => {
    // 🏆 开发期：先注销旧 sw + 清缓存，再注册新版，避免旧缓存死锁
    navigator.serviceWorker.getRegistrations().then(regs => {
      return Promise.all(regs.map(r => r.unregister())).then(() => {
        if ('caches' in window) {
          return caches.keys().then(keys => Promise.all(keys.map(k => caches.delete(k))));
        }
      });
    }).then(() => {
      navigator.serviceWorker.register('./sw.js').catch(() => { /* 离线能力失败不影响主流程 */ });
    }).catch(() => {});
  };
  // app.js 要等 boot 完成才走到这里，load 可能已经过去了：先看 readyState
  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register, { once: true });
}

/** 给不同平台的手动安装说明（HTML） */
export function installSteps() {
  const p = platform();
  if (p === 'ios') {
    return `<ol class="install-steps">
      <li>用 <b>Safari</b> 打开这个网址（微信里打开不行，右上角「…」→ 在浏览器打开）。</li>
      <li>点底部的 <b>分享</b> 按钮（方框加向上箭头）。</li>
      <li>往下滑，选 <b>添加到主屏幕</b>，确认。</li>
    </ol>`;
  }
  if (p === 'android') {
    return `<ol class="install-steps">
      <li>用 <b>Chrome / Edge</b> 打开这个网址。</li>
      <li>点右上角 <b>⋮</b> 菜单。</li>
      <li>选 <b>安装应用</b> 或 <b>添加到主屏幕</b>。</li>
    </ol>`;
  }
  return `<ol class="install-steps">
    <li>Chrome / Edge 地址栏右侧会出现一个 <b>安装</b> 图标，点它。</li>
    <li>找不到的话：菜单 → <b>应用</b> → <b>安装此站点</b>。</li>
    <li>装好后可以像普通 App 一样从桌面/开始菜单打开。</li>
  </ol>`;
}
