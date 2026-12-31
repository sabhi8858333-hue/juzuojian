/**
 * 云端反馈连接器（公开静态镜像安全占位版：不内置云端密钥）。
 * 当前在离线或纯静态托管站运行时，反馈与问卷均使用「教学试用问卷与匿名运行统计」本地存储与 CSV/MD 导出。
 */

const CONFIG = {
  endpoint: '',
  publishableKey: '',
  oauthRelayBaseUrl: ''
};

const TOKEN_KEY = 'studio:feedbackToken';

export function cloudReady() {
  return false;
}

export async function submitFeedback() {
  throw new Error('当前静态镜像未连接云服务，请使用本页「教学试用问卷（8 题）」离线导出功能');
}

export function savedToken() {
  try { return localStorage.getItem(TOKEN_KEY) || ''; } catch { return ''; }
}

export function rememberToken(t) {
  try {
    if (t) localStorage.setItem(TOKEN_KEY, t);
    else localStorage.removeItem(TOKEN_KEY);
  } catch { /* ignore */ }
}

export async function fetchFeedback() {
  return [];
}
