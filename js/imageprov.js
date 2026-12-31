/**
 * 定帧图来源。
 *
 * 动态漫只要图，不要视频——这是能不能"免费、不限量、不排队"的关键。
 *
 * 两条路：
 *   · zhipu  —— 智谱 CogView-3-Flash。免费模型，不扣额度，一张约 8 秒。
 *   · free   —— Pollinations，无需任何 Key，公网直接出图；
 *               免费档有速率限制（同 IP 约 45 秒一张），所以只当兜底。
 *
 * 两者都失败时明确报错，不假装成功——这比给用户一堆糊图更负责。
 */
import { createImage, VideoError } from './videoapi.js';
import { classifyThrown, errorCodeOf } from './upstream-error.js';
import { state, cleanKey } from './store.js';

export const IMAGE_PROVIDERS = [
  {
    id: 'auto',
    name: '自动（免费优先）',
    note: '先用智谱的免费出图模型（快），不行再用无需 Key 的免费图源（慢但一定能出）'
  },
  {
    id: 'zhipu',
    name: '智谱免费档（快 · 画质一般）',
    note: '免费模型，一张约 8 秒；需要填 Key'
  },
  {
    id: 'free',
    name: '免费图源 flux（慢 · 更细）',
    note: '不用填任何东西，画质比免费档细，同一网络下约 45 秒一张，适合定稿前重画几张'
  }
];

export function providerById(id) {
  return IMAGE_PROVIDERS.find(p => p.id === id) || IMAGE_PROVIDERS[0];
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

/**
 * 智谱免费出图。
 *
 * 实测它的免费模型只允许 1 个并发，第二个立刻回 1302「速率限制」。
 * 所以这里加一把进程内的锁：不管界面上开几路并发，真正打到上游的永远是一条。
 * 再加一层退避重试，撞上了等两秒再来，不要直接把这一镜判死。
 */
let zhipuLock = Promise.resolve();
function withZhipuLock(fn) {
  const run = zhipuLock.then(fn, fn);
  zhipuLock = run.then(() => {}, () => {});
  return run;
}

async function stillByZhipu({ prompt, width, height, signal, model = 'cogview-3-flash' }) {
  // 1344×768 / 768×1344 是实测能过的尺寸，两个模型都吃
  const size = width > height ? '1344x768' : height > width ? '768x1344' : '1024x1024';
  return withZhipuLock(async () => {
    let lastErr = null;
    for (let i = 0; i < 5; i++) {
      if (signal && signal.aborted) throw new VideoError('ABORT', '已停止');
      try {
        const r = await createImage({ prompt, size, model, signal });
        return { url: r.url, provider: 'zhipu' };
      } catch (e) {
        if (e && e.code === 'ABORT') throw e;
        lastErr = e;
        // 分类决定要不要重试：余额不足、Key 不被认可、模型不存在——重发多少次都一样，
        // 只会让用户对着一句"太频繁"干等八秒。只有排队 / 限流 / 内容审核抖动才值得再发。
        const info = classifyThrown(e);
        if (!info.retry) {
          throw new VideoError(errorCodeOf(info.kind), info.message + (info.hint ? ' ' + info.hint : ''));
        }
        await sleep(1400 + i * 1100);
      }
    }
    throw lastErr || new VideoError('IMG', '出图没成功，稍后再试');
  });
}

/**
 * 免费图源：走本机/线上的 /api/freeimg 代理。
 * 代理会代我们等它的限流窗口，并把结果缓存下来，同一镜重跑不用再排。
 */
async function stillByFree({ prompt, width, height, seed, signal, onNote }) {
  const q = new URLSearchParams({
    prompt,
    w: String(Math.round(width)),
    h: String(Math.round(height)),
    seed: String(seed == null ? Math.floor(Math.random() * 1e6) : seed)
  });
  for (let attempt = 0; attempt < 3; attempt++) {
    let res;
    try {
      res = await fetch('/api/freeimg?' + q.toString(), { signal });
    } catch (e) {
      if (signal && signal.aborted) throw new VideoError('ABORT', '已停止');
      throw new VideoError('NETWORK', '连不上本机服务');
    }
    if (res.ok) return { url: '/api/freeimg?' + q.toString(), provider: 'free' };
    if (res.status === 429) {
      const wait = Number(res.headers.get('retry-after')) || 20;
      if (onNote) onNote(`免费图源在限流，等 ${wait} 秒再试…`);
      if (attempt < 2) { await sleep(Math.min(50, wait) * 1000); continue; }
    }
    let msg = '';
    try { const j = await res.json(); msg = (j.error && j.error.message) || ''; } catch { /* 忽略 */ }
    throw new VideoError('IMG', msg || ('免费图源失败（' + res.status + '）'));
  }
  throw new VideoError('IMG', '免费图源一直排不上，稍后再试');
}

/**
 * 出一张定帧图。
 * @returns {Promise<{url:string, provider:string}>}
 */
export async function generateStill({ prompt, width = 1344, height = 768, seed, provider = 'auto', signal, onNote }) {
  const id = providerById(provider).id;
  const hasKey = !!cleanKey(state.settings.apiKey);
  // 只剩免费档：智谱免费模型 → 无需 Key 的公共图源。付费的 CogView-4 已经删掉。
  const tries = (id === 'auto' || id === 'zhipu') && hasKey ? ['zhipu', 'free'] : ['free'];

  const errs = [];
  for (const p of tries) {
    try {
      if (p === 'zhipu') return await stillByZhipu({ prompt, width, height, signal, model: 'cogview-3-flash' });
      return await stillByFree({ prompt, width, height, seed, signal, onNote });
    } catch (e) {
      if (e && e.code === 'ABORT') throw e;
      errs.push((p === 'zhipu' ? '免费出图：' : '免费图源：') + ((e && e.message) || '失败'));
      if (onNote) onNote('这个图源没成功，换下一个');
    }
  }
  // 两个来源都失败时，把两条原因都说出来——只说最后一条会让人以为是同一个问题
  throw new VideoError('IMG', errs.join('；') || '出图失败');
}

/** 图片能不能直接放进 <img>/<canvas>：本机代理是相对路径，远端要再过一层 /api/media */
export function imageSrc(url) {
  const s = String(url || '');
  if (!s) return '';
  // data:/blob: 是浏览器本地的，别塞进代理；相对路径也用不着代理
  if (s.startsWith('/') || s.startsWith('data:') || s.startsWith('blob:')) return s;
  return '/api/media?url=' + encodeURIComponent(s);
}
