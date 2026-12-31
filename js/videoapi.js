/**
 * 首帧图 / 媒体地址的调用封装（只保留免费路径）。
 *
 * 以前这里还封装了视频任务（createVideo / waitVideo），那是按量计费的接口；
 * 现在成片只用免费出图 + 本机运镜，视频任务整段删掉了。
 * 图片仍然走本机 /api/image、/api/media，避免浏览器直连被 CORS 拦。
 */
import { state, cleanKey } from './store.js';
import { classifyUpstream, errorCodeOf } from './upstream-error.js';

export class VideoError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'VideoError';
    this.code = code;
  }
}

function authHeaders() {
  const key = cleanKey(state.settings.apiKey);
  return {
    'Content-Type': 'application/json',
    'Authorization': 'Bearer ' + key,
    'X-Studio-Key': key
  };
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function readError(res) {
  let msg = '';
  let code = '';
  try {
    const j = await res.json();
    msg = (j && j.error && j.error.message) || j.message || '';
    code = String((j && j.error && j.error.code) || '');
  } catch { /* 不是 JSON */ }
  return { msg: msg || ('请求失败（' + res.status + '）'), code };
}

/** 提交一个视频任务，返回任务号。拥堵时自动退避重试。 */
export async function createImage({ prompt, model = 'cogview-3-flash', size, signal }) {
  if (!cleanKey(state.settings.apiKey)) throw new VideoError('NO_KEY', '还没有配置模型 Key');
  let res;
  try {
    res = await fetch('/api/image', {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ prompt, model, size }),
      signal
    });
  } catch (e) {
    if (signal && signal.aborted) throw new VideoError('ABORT', '已停止');
    throw new VideoError('NETWORK', '连不上本地服务：' + (e.message || e));
  }
  if (!res.ok) {
    // 429 在上游有三种意思（余额不足 / 排队 / 太频繁），400 也可能是模型名写错。
    // 不分类的话，"余额不足"会被显示成"太频繁"，用户以为 API 坏了。
    const { msg, code } = await readError(res);
    const info = classifyUpstream({ status: res.status, code, detail: msg });
    throw new VideoError(errorCodeOf(info.kind), info.message);
  }
  const j = await res.json();
  const item = (j.data && j.data[0]) || {};
  const url = item.url || item.image_url || '';
  if (!url) throw new VideoError('NO_URL', '图片任务没返回地址');
  return { url };
}

/** 浏览器里播放、录制都要同源，统一走这个 */
export function mediaUrl(url) {
  return '/api/media?url=' + encodeURIComponent(url);
}

export function downloadMedia(url, name) {
  const a = document.createElement('a');
  a.href = mediaUrl(url) + '&download=' + encodeURIComponent(name || 'clip.mp4');
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
}
