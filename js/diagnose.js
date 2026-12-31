/**
 * 体检中心：一次把「这台机器到底能不能用」问清楚。
 *
 * 为什么要它：功能一多，出问题时界面上往往只剩一句"生成失败"，
 * 分不清是没填 Key、额度用完了、还是这台浏览器根本录不了视频。
 * 这里把每个环节单独问一遍，每项给一句人话 + 一句"怎么办"，
 * 用户不用猜，也不用把报错截图发出去问人。
 *
 * 设计上刻意不碰 DOM：只返回数据，由设置页负责画。
 * 这样单测、巡检、命令行都能直接复用同一套判断。
 */
import { state, summary, getMeta, setMeta, cleanKey } from './store.js';
import { testConnection } from './ai.js';
import { classifyUpstream, classifyThrown } from './upstream-error.js';

/** 录制格式候选，顺序即优先级：mp4 在前，剪映和手机相册直接认 */
export const RECORD_MIMES = [
  'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
  'video/mp4',
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm'
];

export const LEVELS = {
  ok: { label: '通过', rank: 0 },
  warn: { label: '注意', rank: 1 },
  fail: { label: '有问题', rank: 2 },
  skip: { label: '跳过', rank: 0 }
};

/** 从一堆检查项里取最差的一档，给页面顶部那个总状态用 */
export function overall(items) {
  const list = Array.isArray(items) ? items : [];
  if (!list.length) return 'skip';
  let worst = 'ok';
  for (const it of list) {
    const level = it && LEVELS[it.level] ? it.level : 'skip';
    if (level === 'skip') continue;
    if ((LEVELS[level].rank || 0) > (LEVELS[worst].rank || 0)) worst = level;
  }
  // 一项都没真跑过时，别把"全跳过"说成"通过"
  if (worst === 'ok' && list.every(it => !it || it.level === 'skip')) return 'skip';
  return worst;
}

/** 挑一个浏览器真支持的录制格式（mp4 优先，剪映直接认） */
export function pickRecordMime(supported) {
  if (typeof supported !== 'function') return '';
  for (const m of RECORD_MIMES) {
    try {
      if (supported(m)) return m;
    } catch { /* 有些浏览器对畸形串会抛错，跳过 */ }
  }
  return '';
}

export function fmtSize(bytes) {
  const n = Number(bytes);
  if (!Number.isFinite(n) || n <= 0) return '0';
  if (n < 1024) return n + ' B';
  if (n < 1024 * 1024) return (n / 1024).toFixed(0) + ' KB';
  if (n < 1024 * 1024 * 1024) return (n / 1024 / 1024).toFixed(1) + ' MB';
  return (n / 1024 / 1024 / 1024).toFixed(2) + ' GB';
}

/** 把上游报错翻译成"下一步做什么"——统一走 upstream-error，别处再写一套 */
export function hintFor(err) {
  const msg = String((err && err.message) || err || '');
  // 语音引擎是这台机器的事，不属于上游模型错误，单独说
  if (/edge-tts|语音引擎/i.test(msg)) {
    return '这台机器没装语音引擎：pip install edge-tts，装完重启服务；线上版没有 Python，配音只能在本机用。';
  }
  const info = classifyThrown(err);
  return info.hint || '';
}

const keyOf_ = () => cleanKey(state.settings.apiKey);
const authHeaders_ = () => {
  const key = keyOf_();
  return key ? { 'Authorization': 'Bearer ' + key, 'X-Studio-Key': key } : {};
};

function withTimeout(promise, ms, msg) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(msg)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

export const CHECKS = [
  {
    id: 'server',
    name: '本机服务 / 网关',
    async run() {
      const r = await fetch('/healthz', { cache: 'no-store' });
      if (!r.ok) throw new Error('服务回了 HTTP ' + r.status);
      const j = await r.json().catch(() => ({}));
      return {
        level: 'ok',
        detail: j && j.ok
          ? (j.cloud ? '服务在跑，已接云端网关' : '服务在跑（本机直连模式）')
          : '服务有响应'
      };
    }
  },
  {
    id: 'storage',
    name: '本地存储',
    async run() {
      const stamp = 'ping-' + Date.now();
      await setMeta('diag:ping', stamp);
      const back = await getMeta('diag:ping');
      if (back !== stamp) throw new Error('写进去读回来不一致，浏览器可能在无痕模式');
      await setMeta('diag:ping', '');
      const s = summary();
      let quota = '';
      try {
        const est = globalThis.navigator?.storage?.estimate ? await globalThis.navigator.storage.estimate() : null;
        if (est && est.quota) quota = `；已用 ${fmtSize(est.usage)} / 可用 ${fmtSize(est.quota)}`;
      } catch { /* 有些浏览器不给配额，不影响结论 */ }
      return {
        level: 'ok',
        detail: `能读能写：${s.scriptCount} 个剧本、${s.materialCount} 条素材、${s.storyboardCount} 张分镜表${quota}`
      };
    }
  },
  {
    id: 'record',
    name: '录制导出（成片）',
    async run() {
      if (typeof globalThis.MediaRecorder === 'undefined') {
        throw new Error('这个浏览器没有 MediaRecorder，成片导不出来');
      }
      const mime = pickRecordMime(m => globalThis.MediaRecorder.isTypeSupported(m));
      if (!mime) throw new Error('这个浏览器没有一种能用的录制格式');
      const canvas = globalThis.document?.createElement?.('canvas');
      if (!canvas || typeof canvas.captureStream !== 'function') {
        throw new Error('canvas.captureStream 不可用，画面录不下来');
      }
      const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!AC) throw new Error('没有 AudioContext，配音和配乐排不进成片');
      if (/mp4/i.test(mime)) {
        return { level: 'ok', detail: '能直接录 MP4（H.264 + AAC），剪映、手机相册都认' };
      }
      return {
        level: 'warn',
        detail: '只能录 ' + mime.split(';')[0].replace('video/', '').toUpperCase() + '，剪映要先转码',
        hint: '换 Chrome / Edge 打开这个网站就能录 MP4'
      };
    }
  },
  {
    id: 'ai',
    name: 'AI 模型',
    async run() {
      if (!keyOf_()) {
        return {
          level: 'warn',
          detail: '还没填 Key：生成 / 润色 / 续写会退到本地模板，能出骨架但写不出新情节',
          hint: '设置里填一个智谱 Key（glm-4-flash 有免费额度），填完点「测试连接」'
        };
      }
      const t0 = Date.now();
      const reply = await withTimeout(testConnection(), 30000, '模型 30 秒没回（上游在排队）');
      const ms = Date.now() - t0;
      return {
        level: ms > 12000 ? 'warn' : 'ok',
        detail: `${state.settings.model || 'glm-4-flash'} 连通，${ms} ms 回了「${String(reply || '').slice(0, 16)}」`
          + (ms > 12000 ? '（偏慢，免费档高峰期正常）' : '')
      };
    }
  },
  {
    id: 'image',
    name: '出图（分镜首帧）',
    async run() {
      const r = await fetch('/api/image', { cache: 'no-store', headers: authHeaders_() });
      if (r.status === 405) {
        return { level: 'skip', detail: '服务端是旧版本，查不到出图能力（不影响出图）' };
      }
      if (!r.ok) throw new Error('能力查询失败 HTTP ' + r.status);
      const j = await r.json();
      if (!j.hasKey) {
        return {
          level: 'warn',
          detail: '没带 Key：分镜首帧只能走免费公共通道，画质不稳、偶尔 404',
          hint: '填上 Key 后用免费档 cogview-3-flash 出首帧，稳定得多'
        };
      }
      return {
        level: 'ok',
        detail: `可以出图：${(j.free || []).join(' / ') || 'cogview-3-flash'} 免费档（1 并发，排队会自动重试）`
      };
    }
  },
  {
    id: 'imagelive',
    name: '出图（真发一张）',
    async run() {
      const key = keyOf_();
      if (!key) {
        return {
          level: 'skip',
          detail: '没填 Key，跳过真发图的检查（免费公共图源仍然可用，只是不稳）'
        };
      }
      // 能力接口说"可以出图"不等于真出得来：账号欠费时它照样报能出。
      // 所以这里真发一张最小的图，把"余额不足 / 排队 / 模型下线"当场问出来。
      const t0 = Date.now();
      const g = await fetch('/api/image', {
        method: 'POST',
        cache: 'no-store',
        headers: { ...authHeaders_(), 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: '体检用图：清晨窗台上的一杯水，安静的光，无人物无文字',
          model: 'cogview-3-flash',
          size: '1024x1024'
        })
      });
      if (!g.ok) {
        const j = await g.json().catch(() => ({}));
        const info = classifyUpstream({
          status: g.status,
          code: j && j.error && j.error.code,
          detail: (j && j.error && j.error.message) || ''
        });
        throw new Error(info.message + (info.hint ? ' ' + info.hint : ''));
      }
      const secs = ((Date.now() - t0) / 1000).toFixed(1);
      return {
        level: Number(secs) > 25 ? 'warn' : 'ok',
        detail: `真发出一张图，用了 ${secs} 秒：免费档 cogview-3-flash 这条链是通的`
          + (Number(secs) > 25 ? '（偏慢，免费档高峰期正常）' : '')
      };
    }
  },
  {
    id: 'tts',
    name: '配音（成片旁白）',
    async run() {
      const r = await fetch('/api/tts/status', { cache: 'no-store' });
      if (!r.ok) throw new Error('语音状态查询失败 HTTP ' + r.status);
      const j = await r.json();
      if (!j.available) throw new Error(j.note || '语音引擎不可用');
      return { level: 'ok', detail: 'Edge 神经音色可用：免费、不用 Key，每句 2–3 秒' };
    }
  },
  {
    id: 'data',
    name: '作品数据',
    async run() {
      const s = summary();
      const total = s.scriptCount + s.materialCount + s.polishCount + s.storyboardCount + s.annotationCount;
      if (!total) {
        return {
          level: 'warn',
          detail: '还什么都没有：先去「创作」写一个，或者到「素材库」导一批',
          hint: '换设备 / 清缓存之前记得导出备份'
        };
      }
      return {
        level: 'ok',
        detail: `${s.scriptCount} 个剧本 / ${s.materialCount} 条素材 / ${s.polishCount} 份润色稿 / ${s.storyboardCount} 张分镜表`
      };
    }
  }
];

/**
 * 逐项跑一遍。onStep 用来边跑边画，不必等全部结束。
 * 单项抛错不算整体失败——记成"有问题"继续跑下一项，
 * 因为用户更需要一次看到全部问题，而不是修一个发现一个。
 */
export async function runDiagnosis(onStep) {
  const items = [];
  for (let i = 0; i < CHECKS.length; i++) {
    const check = CHECKS[i];
    const t0 = (globalThis.performance?.now?.() ?? Date.now());
    let item;
    try {
      const r = (await check.run()) || {};
      item = {
        id: check.id,
        name: check.name,
        level: LEVELS[r.level] ? r.level : 'ok',
        detail: r.detail || '正常',
        hint: r.hint || ''
      };
    } catch (e) {
      item = {
        id: check.id,
        name: check.name,
        level: 'fail',
        detail: (e && e.message) || String(e),
        hint: hintFor(e)
      };
    }
    item.ms = Math.round((globalThis.performance?.now?.() ?? Date.now()) - t0);
    items.push(item);
    if (onStep) {
      try { onStep(item, i + 1, CHECKS.length, items); } catch { /* 画面出错不影响体检 */ }
    }
  }
  return { items, overall: overall(items), at: Date.now() };
}

export function overallLabel(level) {
  return {
    ok: '全部正常，可以放心用',
    warn: '能用，但有几项建议处理',
    fail: '有环节用不了，按提示处理',
    skip: '没有可检查的项'
  }[level] || '未知';
}
