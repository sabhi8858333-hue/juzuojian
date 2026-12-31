/**
 * 动态漫渲染内核：把「一张张定帧图」变成一条会动、看得懂的片子。
 *
 * 为什么不再把画面交给视频模型：
 *   视频模型（CogVideoX 那一类）擅长"动起来"，但不擅长"讲清楚"——
 *   它会自作主张加动作、改人数、糊掉脸，几分钟的片子剪起来接不上，
 *   观众看完不知道发生了什么。用户说的"看不懂"就是这个。
 *
 * 这个模块走的是行业里成熟的另一条路：animatic / 动态漫。
 *   清晰的定帧 + 有目的的运镜 + 明确的转场 + 台词字幕 = 一定看得懂。
 *   而且完全本地，免费、不限量、不排队。
 *
 * 这里只放纯逻辑和 canvas 绘制，不碰网络、不碰 DOM 状态，方便单测。
 */

/* ---------------- 缓动 ---------------- */

export const easeInOut = t => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
export const easeOut = t => 1 - Math.pow(1 - t, 3);
export const clamp01 = t => (t < 0 ? 0 : t > 1 ? 1 : t);

/* ---------------- 镜头运动计划 ---------------- */

/**
 * 一镜怎么动，由「景别 + 运镜」决定，不是随机。
 * 规则来自剪辑常识：
 *   · 全景/远景 —— 横移或缓慢推，让观众先看清空间
 *   · 中景 —— 轻推，保持稳定
 *   · 近景/特写 —— 微推或几乎不动，动了就晕
 *   · 推/拉/摇/移/跟，按分镜里写的来，冲突时以分镜为准
 */
export function cameraPlan(shot = {}, index = 0) {
  const size = String(shot.size || '中景');
  const cam = String(shot.camera || '');
  const wide = /远景|大全景|全景/.test(size);
  const close = /特写|近景/.test(size);
  const amp = wide ? 1 : close ? 0.42 : 0.68;

  let type = 'push';
  if (/拉|后拉|拉开/.test(cam)) type = 'pull';
  else if (/摇|横移|移|跟|环绕/.test(cam)) type = index % 2 ? 'panL' : 'panR';
  else if (/升|降|俯仰|仰/.test(cam)) type = /降|俯/.test(cam) ? 'tiltD' : 'tiltU';
  else if (/推|前推/.test(cam)) type = 'push';
  else if (close) type = 'push';
  else if (wide) type = index % 2 ? 'panR' : 'panL';

  // 相邻同一种运动容易看出"一张图在平移"，这里隔镜换一下
  if (type === 'push' && index % 3 === 2) type = 'sway';

  // 缩放幅度要克制：1.06 → 1.15 就够了。
  // 之前算成 1.8 倍，等于把画面怼到人脸的一个局部，观众只会看到一堆色块。
  const z0 = 1.06 + 0.02 * amp;
  const z1 = z0 + 0.085 * amp;
  const pan = 0.032 * amp;
  return {
    type,
    from: { scale: type === 'pull' ? z1 : z0, x: 0, y: 0, rot: 0 },
    to: {
      scale: type === 'pull' ? z0 : z1,
      x: type === 'panL' ? pan : type === 'panR' ? -pan : type === 'sway' ? pan * 0.55 : 0,
      y: type === 'tiltU' ? -pan * 0.85 : type === 'tiltD' ? pan * 0.85 : 0,
      rot: type === 'sway' ? 0.004 : 0
    }
  };
}

/** 一镜该占多少秒：台词要读得完，动作要看得清 */
export function shotSeconds(shot = {}, opts = {}) {
  const base = Number(shot.dur) || Number(shot.seconds) || 0;
  const line = String(shot.line || '').trim();
  const chars = Array.from(line).length;
  // 中文口播约 5.2 字/秒，再留 0.8 秒给人反应
  const byLine = chars ? chars / 5.2 + 0.9 : 0;
  const bySize = /远景|大全景|全景/.test(String(shot.size || '')) ? 2.6 : 2.2;
  const want = Math.max(base || 0, byLine, bySize);
  const min = opts.min || 1.8;
  const max = opts.max || 8;
  return Math.round(Math.min(max, Math.max(min, want)) * 10) / 10;
}

/* ---------------- 画面处理 ---------------- */

/** 取一个可用的 2D 上下文（离屏 canvas） */
function canvasOf(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(2, Math.round(w));
  c.height = Math.max(2, Math.round(h));
  return c;
}

function grayOf(data, w, h) {
  const g = new Uint8ClampedArray(w * h);
  for (let i = 0, p = 0; i < g.length; i++, p += 4) {
    g[i] = (data[p] * 0.299 + data[p + 1] * 0.587 + data[p + 2] * 0.114) | 0;
  }
  return g;
}

/** 简单 Sobel 描边，返回 0–255 的边缘强度 */
function edgesOf(gray, w, h) {
  const out = new Uint8ClampedArray(w * h);
  const at = (x, y) => gray[Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))];
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const tl = at(x - 1, y - 1), t = at(x, y - 1), tr = at(x + 1, y - 1);
      const l = at(x - 1, y), r = at(x + 1, y);
      const bl = at(x - 1, y + 1), b = at(x, y + 1), br = at(x + 1, y + 1);
      const gx = (tr + 2 * r + br) - (tl + 2 * l + bl);
      const gy = (bl + 2 * b + br) - (tl + 2 * t + tr);
      out[y * w + x] = Math.min(255, Math.abs(gx) + Math.abs(gy));
    }
  }
  return out;
}

/** 色阶量化：把连续色调压成有限档，看起来像"平涂上色" */
function posterize(data, levels = 7, sat = 1.12) {
  const step = 255 / (levels - 1);
  const lut = new Uint8ClampedArray(256);
  for (let i = 0; i < 256; i++) lut[i] = Math.round(Math.round(i / step) * step);
  for (let p = 0; p < data.length; p += 4) {
    let r = data[p], g = data[p + 1], b = data[p + 2];
    if (sat !== 1) {
      const l = r * 0.299 + g * 0.587 + b * 0.114;
      r = l + (r - l) * sat;
      g = l + (g - l) * sat;
      b = l + (b - l) * sat;
    }
    data[p] = lut[Math.max(0, Math.min(255, r | 0))];
    data[p + 1] = lut[Math.max(0, Math.min(255, g | 0))];
    data[p + 2] = lut[Math.max(0, Math.min(255, b | 0))];
  }
}

/**
 * 轻锐化（3×3 反锐化遮罩）。
 * 色阶量化会把细节压平，看着"糊成一片"；补一点点锐化，
 * 边缘就回来了，而且不会像纯锐化滤镜那样起白边。
 */
function sharpen(ctx, w, h, amount = 0.35) {
  const img = ctx.getImageData(0, 0, w, h);
  const src = new Uint8ClampedArray(img.data);
  const d = img.data;
  const k = amount;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = (y * w + x) * 4;
      for (let c = 0; c < 3; c++) {
        const center = src[i + c];
        const sum = src[i - 4 + c] + src[i + 4 + c] + src[i - w * 4 + c] + src[i + w * 4 + c];
        d[i + c] = center + (center * 4 - sum) * k * 0.25;
      }
    }
  }
  ctx.putImageData(img, 0, 0);
}

/** 纸纹/噪点底，用来给画面加"手作感" */
function paperTexture(w, h, seed = 3) {
  const c = canvasOf(w, h);
  const x = c.getContext('2d');
  x.fillStyle = '#f6efe2';
  x.fillRect(0, 0, w, h);
  let s = seed * 9301 + 49297;
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  x.globalAlpha = 0.10;
  for (let i = 0; i < (w * h) / 120; i++) {
    const px = rnd() * w, py = rnd() * h;
    x.fillStyle = rnd() > 0.5 ? '#8b7757' : '#ffffff';
    x.fillRect(px, py, 1 + rnd() * 2, 1 + rnd() * 2);
  }
  x.globalAlpha = 1;
  return c;
}

/**
 * 把一张图处理成某种"画法"。
 * 只在换镜时做一次，之后每帧只是贴图 + 变换，性能可控。
 *
 * @returns {HTMLCanvasElement}
 */
export function applyTreat(src, treat = 'none', opts = {}) {
  const w = opts.width || src.naturalWidth || src.width;
  const h = opts.height || src.naturalHeight || src.height;
  const out = canvasOf(w, h);
  const ctx = out.getContext('2d');

  if (treat === 'pixel') {
    // 先缩小再用最近邻放大，得到硬边像素块
    const small = canvasOf(w / 8, h / 8);
    const sx = small.getContext('2d');
    sx.imageSmoothingEnabled = true;
    sx.drawImage(src, 0, 0, small.width, small.height);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(small, 0, 0, w, h);
    ctx.globalAlpha = 0.16;
    ctx.fillStyle = '#1d2233';
    ctx.fillRect(0, 0, w, h);
    ctx.globalAlpha = 1;
    return out;
  }

  // 赛璐璐/漫画先做一次极轻的模糊：源图里的 JPEG 噪点被色阶量化一放大，
  // 就会变成脸上一块块蓝紫色的斑。先抹平再量化，颜色才干净。
  if (treat === 'toon' || treat === 'comic') {
    try { ctx.filter = 'blur(1.1px)'; } catch { /* 老浏览器不支持就算了 */ }
  }
  ctx.drawImage(src, 0, 0, w, h);
  ctx.filter = 'none';
  if (treat === 'none') return out;

  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;

  if (treat === 'toon') {
    posterize(d, 8, 1.12);
    ctx.putImageData(img, 0, 0);

    // 描边在"半分辨率"上算：原尺寸算会把 JPEG 噪点也当成线条，
    // 出来一脸黑点，看起来脏。缩一半再找边，线条干净得多，也快 4 倍。
    const hw = Math.max(2, Math.round(w / 2));
    const hh = Math.max(2, Math.round(h / 2));
    const half = canvasOf(hw, hh);
    const hx = half.getContext('2d');
    hx.imageSmoothingEnabled = true;
    hx.drawImage(src, 0, 0, hw, hh);
    const hd = hx.getImageData(0, 0, hw, hh).data;
    const gray = grayOf(hd, hw, hh);
    const edge = edgesOf(gray, hw, hh);

    const line = canvasOf(hw, hh);
    const lctx = line.getContext('2d');
    const limg = lctx.createImageData(hw, hh);
    for (let i = 0, p = 0; i < edge.length; i++, p += 4) {
      const e = edge[i];
      // 阈值抬高：只留真正的结构线（轮廓、衣褶、窗框），不画噪点
      const a = e > 62 ? Math.min(150, (e - 62) * 1.35) : 0;
      limg.data[p] = 26; limg.data[p + 1] = 22; limg.data[p + 2] = 26; limg.data[p + 3] = a;
    }
    lctx.putImageData(limg, 0, 0);
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.globalAlpha = 0.9;
    ctx.drawImage(line, 0, 0, w, h);
    ctx.restore();
    // 量化之后补一点锐度，不然整张图是"糊的平涂"
    try { sharpen(ctx, w, h, 0.42); } catch { /* 忽略 */ }
    return out;
  }

  if (treat === 'ink') {
    // 水墨：灰度 + 冷调 + 只留最重的笔触
    const gray = grayOf(d, w, h);
    for (let i = 0, p = 0; i < gray.length; i++, p += 4) {
      const v = 236 - (255 - gray[i]) * 0.82;
      d[p] = v * 0.98; d[p + 1] = v * 0.99; d[p + 2] = v * 1.0;
    }
    ctx.putImageData(img, 0, 0);
    const edge = edgesOf(gray, w, h);
    const line = ctx.createImageData(w, h);
    for (let i = 0, p = 0; i < edge.length; i++, p += 4) {
      const a = edge[i] > 26 ? Math.min(150, (edge[i] - 26) * 1.5) : 0;
      line.data[p] = 28; line.data[p + 1] = 30; line.data[p + 2] = 34; line.data[p + 3] = a;
    }
    const lc = canvasOf(w, h);
    lc.getContext('2d').putImageData(line, 0, 0);
    ctx.drawImage(lc, 0, 0);
    ctx.globalAlpha = 0.18;
    ctx.globalCompositeOperation = 'multiply';
    ctx.drawImage(paperTexture(w, h, 11), 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    return out;
  }

  if (treat === 'comic') {
    // 黑白漫画：灰度 + 网点
    const gray = grayOf(d, w, h);
    for (let i = 0, p = 0; i < gray.length; i++, p += 4) {
      const v = Math.max(0, Math.min(255, (gray[i] - 128) * 1.28 + 132));
      d[p] = v; d[p + 1] = v; d[p + 2] = v;
    }
    ctx.putImageData(img, 0, 0);
    const edge = edgesOf(gray, w, h);
    const dot = 4;
    ctx.save();
    ctx.fillStyle = 'rgba(20,18,16,.55)';
    for (let y = 0; y < h; y += dot) {
      for (let x = 0; x < w; x += dot) {
        const g = gray[Math.min(h - 1, y) * w + Math.min(w - 1, x)] / 255;
        if (g < 0.72) {
          const r = (1 - g) * dot * 0.52;
          ctx.beginPath();
          ctx.arc(x + dot / 2, y + dot / 2, r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    ctx.restore();
    const line = ctx.createImageData(w, h);
    for (let i = 0, p = 0; i < edge.length; i++, p += 4) {
      const a = edge[i] > 60 ? 220 : 0;
      line.data[p] = 16; line.data[p + 1] = 16; line.data[p + 2] = 16; line.data[p + 3] = a;
    }
    const lc = canvasOf(w, h);
    lc.getContext('2d').putImageData(line, 0, 0);
    ctx.drawImage(lc, 0, 0);
    return out;
  }

  if (treat === 'water') {
    // 水彩：降饱和 + 提亮 + 纸纹
    for (let p = 0; p < d.length; p += 4) {
      const l = d[p] * 0.299 + d[p + 1] * 0.587 + d[p + 2] * 0.114;
      d[p] = l + (d[p] - l) * 0.72 + 10;
      d[p + 1] = l + (d[p + 1] - l) * 0.72 + 8;
      d[p + 2] = l + (d[p + 2] - l) * 0.72 + 4;
    }
    ctx.putImageData(img, 0, 0);
    ctx.globalAlpha = 0.26;
    ctx.globalCompositeOperation = 'multiply';
    ctx.drawImage(paperTexture(w, h, 7), 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    return out;
  }

  if (treat === 'clay') {
    // 黏土定格：暖、柔、轻雾
    for (let p = 0; p < d.length; p += 4) {
      d[p] = d[p] * 1.04 + 9;
      d[p + 1] = d[p + 1] * 1.0 + 5;
      d[p + 2] = d[p + 2] * 0.95 + 2;
    }
    ctx.putImageData(img, 0, 0);
    ctx.globalAlpha = 0.08;
    ctx.fillStyle = '#fff3e0';
    ctx.fillRect(0, 0, w, h);
    ctx.globalAlpha = 1;
    return out;
  }

  ctx.putImageData(img, 0, 0);
  return out;
}

/* ---------------- 每帧的装饰 ---------------- */

/** 胶片颗粒：用一张小噪点图平铺 + 每帧换偏移，比逐像素快得多 */
export function makeGrain(size = 128) {
  const c = canvasOf(size, size);
  const x = c.getContext('2d');
  const img = x.createImageData(size, size);
  let s = 12345;
  const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  for (let p = 0; p < img.data.length; p += 4) {
    const v = 128 + (rnd() - 0.5) * 90;
    img.data[p] = img.data[p + 1] = img.data[p + 2] = v;
    img.data[p + 3] = 26;
  }
  x.putImageData(img, 0, 0);
  return c;
}

export function drawGrain(ctx, w, h, tile, t = 0, alpha = 0.07) {
  if (!tile) return;
  const ox = Math.floor((t * 37) % tile.width);
  const oy = Math.floor((t * 53) % tile.height);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.globalCompositeOperation = 'overlay';
  for (let y = -oy; y < h; y += tile.height) {
    for (let x = -ox; x < w; x += tile.width) ctx.drawImage(tile, x, y);
  }
  ctx.restore();
}

export function drawVignette(ctx, w, h, strength = 0.34) {
  const g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.28, w / 2, h / 2, Math.max(w, h) * 0.75);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(1, `rgba(0,0,0,${strength})`);
  ctx.save();
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
}

/**
 * 光线扫过：让静止画面有"时间在走"的感觉。
 *
 * 试过把光斑预渲染成贴图再 drawImage，本以为能省掉每帧重建径向渐变，
 * 实测反而慢了 6%（一张 1408×1408 的贴图缩放取样比渐变填充更贵）。
 * 所以这里保留每帧现算——记一笔，省得下一个人再试一遍。
 */
export function drawLightSweep(ctx, w, h, t, opts = {}) {
  const p = clamp01(t % 1);
  const cx = w * (-0.2 + p * 1.4);
  const r = Math.max(w, h) * (opts.size || 0.55);
  const g = ctx.createRadialGradient(cx, h * 0.35, 0, cx, h * 0.35, r);
  g.addColorStop(0, `rgba(255,246,228,${opts.alpha || 0.10})`);
  g.addColorStop(1, 'rgba(255,246,228,0)');
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
}

/* ---------------- 字幕 ---------------- */

function wrapLines(ctx, text, maxWidth, maxLines = 2) {
  const chars = Array.from(String(text || ''));
  const lines = [];
  let cur = '';
  for (const ch of chars) {
    const test = cur + ch;
    if (ctx.measureText(test).width > maxWidth && cur) {
      lines.push(cur);
      cur = ch;
      if (lines.length === maxLines - 1) break;
    } else cur = test;
  }
  if (cur && lines.length < maxLines) lines.push(cur);
  return lines;
}

function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

/**
 * 台词字幕。
 * 短句居中；长句按两行；超过两行就缩字号——观众读不完等于没字幕。
 */
export function drawCaption(ctx, w, h, line, alpha = 1) {
  const text = String(line || '').trim();
  if (!text || alpha <= 0.01) return;
  const vertical = h > w;
  let size = Math.round((vertical ? w : h) * (vertical ? 0.052 : 0.048));
  ctx.save();
  ctx.globalAlpha = Math.min(1, alpha);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  let lines = [];
  for (let i = 0; i < 4; i++) {
    ctx.font = `600 ${size}px "Microsoft YaHei", "PingFang SC", "Noto Sans SC", sans-serif`;
    lines = wrapLines(ctx, text, w * 0.84, 2);
    if (Array.from(text).length <= lines.join('').length + 2 || size <= 18) break;
    size = Math.round(size * 0.9);
  }

  const lh = size * 1.38;
  const boxH = lines.length * lh + size * 0.62;
  const maxLine = Math.max(...lines.map(l => ctx.measureText(l).width));
  const boxW = Math.min(w * 0.9, maxLine + size * 1.3);
  const cx = w / 2;
  const bottom = h - Math.round(h * 0.055);
  const boxY = bottom - boxH;

  // 背后压一层渐变，别让字幕和亮背景糊在一起
  const g = ctx.createLinearGradient(0, boxY - size * 1.6, 0, h);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(1, 'rgba(0,0,0,.55)');
  ctx.fillStyle = g;
  ctx.fillRect(0, boxY - size * 1.6, w, h - boxY + size * 1.6);

  ctx.fillStyle = 'rgba(10,9,8,.5)';
  roundRect(ctx, cx - boxW / 2, boxY, boxW, boxH, size * 0.26);
  ctx.fill();

  ctx.fillStyle = '#fff';
  ctx.shadowColor = 'rgba(0,0,0,.55)';
  ctx.shadowBlur = size * 0.18;
  lines.forEach((l, i) => ctx.fillText(l, cx, boxY + size * 0.31 + lh * (i + 0.5)));
  ctx.restore();
}

/** 片头/片尾卡 */
export function drawTitleCard(ctx, w, h, { title, sub, alpha = 1, ink = false }) {
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  ctx.fillStyle = ink ? '#f4ecdd' : '#0b0a09';
  ctx.fillRect(0, 0, w, h);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = ink ? '#2a241c' : '#f3ece2';
  const ts = Math.round(h * 0.078);
  ctx.font = `600 ${ts}px "Songti SC", "SimSun", "Microsoft YaHei", serif`;
  ctx.fillText(title || '', w / 2, h * 0.45, w * 0.84);
  if (sub) {
    ctx.fillStyle = ink ? 'rgba(42,36,28,.6)' : 'rgba(243,236,226,.55)';
    ctx.font = `400 ${Math.round(h * 0.030)}px "Microsoft YaHei", "PingFang SC", sans-serif`;
    ctx.fillText(sub, w / 2, h * 0.55, w * 0.84);
  }
  ctx.restore();
}

/** 右上角场次小标（可选），让观众知道"到哪一场了" */
export function drawSceneTag(ctx, w, h, text, alpha = 1) {
  if (!text) return;
  const size = Math.max(11, Math.round(h * 0.019));
  ctx.save();
  ctx.globalAlpha = Math.min(1, alpha) * 0.72;
  ctx.font = `500 ${size}px "Microsoft YaHei", "PingFang SC", sans-serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = 'rgba(255,255,255,.82)';
  ctx.shadowColor = 'rgba(0,0,0,.5)';
  ctx.shadowBlur = 6;
  ctx.fillText(text, w * 0.035, h * 0.032);
  ctx.restore();
}

/* ---------------- 把图铺满画布（并留出运动余量） ---------------- */

/**
 * 以"铺满"方式画一张图，再按运镜缩放/平移。
 * 缩放最小 1.06：既留出运镜余量，也把图片边缘的水印裁掉。
 *
 * mouth 是可选的口型层：一张雪碧图 + 当前该取哪一格 + 它在原图里的位置。
 * 它必须在同一个 transform 里画，运镜推上去的时候嘴才跟着脸一起动。
 */
export function drawShotFrame(ctx, img, w, h, state = {}, mouth = null) {
  const iw = img.naturalWidth || img.width || 16;
  const ih = img.naturalHeight || img.height || 9;
  const cover = Math.max(w / iw, h / ih);
  const scale = cover * Math.max(1.06, state.scale || 1);
  const dw = iw * scale;
  const dh = ih * scale;
  const dx = (w - dw) / 2 + (state.x || 0) * w;
  const dy = (h - dh) / 2 + (state.y || 0) * h;
  ctx.save();
  if (state.rot) {
    ctx.translate(w / 2, h / 2);
    ctx.rotate(state.rot);
    ctx.translate(-w / 2, -h / 2);
  }
  ctx.drawImage(img, dx, dy, dw, dh);
  if (mouth && mouth.sheet) {
    const [bx, by, bw, bh] = mouth.box;
    const [cw, ch] = mouth.cell;
    const col = mouth.idx % mouth.cols;
    const row = Math.floor(mouth.idx / mouth.cols);
    ctx.drawImage(
      mouth.sheet,
      col * cw, row * ch, cw, ch,
      dx + bx * scale, dy + by * scale, bw * scale, bh * scale
    );
  }
  ctx.restore();
}

/* ---------------- 转场 ---------------- */

export const TRANSITIONS = [
  { id: 'dip', name: '黑场' },
  { id: 'cross', name: '叠化' },
  { id: 'flash', name: '白闪' },
  { id: 'wipe', name: '划过' }
];

/**
 * 换场用哪种转场：换场（场次变了）用明显的，同场用柔的。
 * 这不是参数，是剪辑语法——同场硬切、换场给个过渡，观众才分得清"换了地方"。
 */
export function transitionFor(prev, next, index = 0) {
  if (!prev) return 'dip';
  if (String(prev.scene || '') !== String(next.scene || '')) {
    return ['dip', 'cross', 'wipe'][index % 3];
  }
  return 'cross';
}

/* ---------------- 时间轴 ---------------- */

/**
 * 把分镜排成时间轴：每镜的起止、秒数、转场。字幕导出和渲染都用它。
 */
export function buildTimeline(shots, opts = {}) {
  const list = (Array.isArray(shots) ? shots : []).filter(Boolean);
  let t = 0;
  const rows = [];
  for (let i = 0; i < list.length; i++) {
    const s = list[i];
    const sec = opts.secondsOf ? opts.secondsOf(s, i) : shotSeconds(s, opts);
    const prev = i ? list[i - 1] : null;
    rows.push({
      no: s.no != null ? s.no : i + 1,
      scene: s.scene || '',
      line: String(s.line || '').trim(),
      seconds: sec,
      start: Math.round(t * 100) / 100,
      end: Math.round((t + sec) * 100) / 100,
      transition: transitionFor(prev, s, i),
      size: s.size || '',
      camera: s.camera || ''
    });
    t += sec;
  }
  return rows;
}
