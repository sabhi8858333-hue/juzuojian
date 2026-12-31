/**
 * 配音：按角色分音色，逐句合成，再把音频解成 AudioBuffer。
 *
 * 合成走本机/线上的 /api/tts（服务端用 Edge 神经音色，免费不要 Key）。
 * 客户端只做三件事：选音色、取音频、解码。
 */
import { toast } from './ui.js';
/** 可选音色。gender 用来把角色和音色对上，tone 只是给用户看的说明 */
export const VOICES = [
  { id: 'zh-CN-XiaoxiaoNeural', name: '晓晓 · 女声（温柔）', gender: 'f', tone: '情感戏、日常' },
  { id: 'zh-CN-XiaoyiNeural', name: '晓伊 · 女声（年轻）', gender: 'f', tone: '少女、学生' },
  { id: 'zh-CN-liaoning-XiaobeiNeural', name: '小北 · 女声（东北）', gender: 'f', tone: '生活流、喜感' },
  { id: 'zh-CN-YunxiNeural', name: '云希 · 男声（阳光）', gender: 'm', tone: '年轻主角' },
  { id: 'zh-CN-YunjianNeural', name: '云健 · 男声（浑厚）', gender: 'm', tone: '旁白、长辈' },
  { id: 'zh-CN-YunyangNeural', name: '云扬 · 男声（播报）', gender: 'm', tone: '解说、纪实' },
  { id: 'zh-CN-YunxiaNeural', name: '云夏 · 少年', gender: 'm', tone: '少年、学生' }
];

export function voiceById(id) {
  return VOICES.find(v => v.id === id) || VOICES[0];
}

/** 从人物卡的外形描述里猜性别——只有这一处能拿到线索 */
export function guessGender(text) {
  const s = String(text || '');
  if (/女|她|妹|姐|妈|姨|姑|婆|嫂|少女|姑娘/.test(s)) return 'f';
  if (/男|他|哥|弟|爸|叔|伯|爷|少年|小伙/.test(s)) return 'm';
  return '';
}

/**
 * 给每个角色配音色。
 * 同性别的人不会拿到同一个音色——一句话里两个人都一个声音，观众会懵。
 */
export function castVoices(brief) {
  const chars = (brief && brief.characters) || [];
  const used = new Set();
  const map = {};
  for (const c of chars) {
    const g = guessGender(c.look) || guessGender(c.role) || (used.size % 2 ? 'm' : 'f');
    let pool = VOICES.filter(v => v.gender === g && !used.has(v.id));
    if (!pool.length) pool = VOICES.filter(v => !used.has(v.id));
    if (!pool.length) pool = VOICES;
    const pick = pool[0];
    map[c.name] = pick.id;
    used.add(pick.id);
  }
  return map;
}

/**
 * 这一镜是谁在说话。
 * 镜头脚本里台词已经去掉了「小周：」前缀，所以从空间/画面里找人名。
 */
export function speakerOf(shot, brief) {
  const chars = (brief && brief.characters) || [];
  const hay = String(shot.space || '') + ' ' + String(shot.visual || '');
  const hits = chars.filter(c => c.name && hay.includes(c.name));
  if (!hits.length) return '';
  // 空间里先出现的那个通常就是这一镜的主体
  hits.sort((a, b) => hay.indexOf(a.name) - hay.indexOf(b.name));
  return hits[0].name;
}

const bufCache = new Map();

async function fetchLine(text, voice, rate, signal) {
  const key = [text, voice, rate].join('|');
  if (bufCache.has(key)) return bufCache.get(key);
  const q = new URLSearchParams({ text, voice, rate });
  let res;
  try {
    res = await fetch('/api/tts?' + q.toString(), { signal });
  } catch (e) {
    if (signal && signal.aborted) throw new Error('已停止');
    throw new Error('连不上本机服务');
  }
  if (!res.ok) {
    let msg = '';
    let code = '';
    try {
      const j = await res.json();
      msg = (j.error && j.error.message) || '';
      code = (j.error && j.error.code) || '';
    } catch { /* 不是 JSON */ }
    const err = new Error(msg || ('配音失败（' + res.status + '）'));
    err.code = code || (res.status === 501 ? 'NO_TTS' : 'TTS');
    throw err;
  }
  // 服务端把超长文本截到 5000 字了（安全审计 P2-3），如实告诉用户后半段没念
  if (res.headers.get('x-studio-tts-truncated') === '1') {
    toast('这句超过 5000 字，只朗读前 5000 字', 'warn');
  }
  const buf = await res.arrayBuffer();
  bufCache.set(key, buf);
  return buf;
}

/** 语音引擎在不在（没 Python 的机器就没有） */
let statusCache = null;
export async function probeTts(force = false) {
  if (statusCache && !force) return statusCache;
  try {
    const r = await fetch('/api/tts/status');
    statusCache = await r.json();
  } catch {
    statusCache = { available: false, note: '连不上本机服务' };
  }
  return statusCache;
}

/**
 * 把一集台词全部合成好。
 *
 * @returns {Promise<Array<{no:number, buffer:AudioBuffer, duration:number, voice:string, speaker:string}>>}
 */
export async function buildVoiceTrack(shots, brief, opts = {}) {
  const { ctx, signal, onProgress } = opts;
  const cast = castVoices(brief);
  const narrator = opts.narrator || 'zh-CN-YunjianNeural';
  const lines = (shots || []).filter(s => String(s.line || '').trim());
  const out = [];
  let done = 0;

  for (const s of lines) {
    if (signal && signal.aborted) throw new Error('已停止');
    const text = String(s.line).trim();
    const who = speakerOf(s, brief);
    const voice = (who && cast[who]) || narrator;
    // 旁白慢一点，对白正常；这一档差别很小，但听起来是两个人
    const rate = who ? '+2%' : '-4%';
    if (onProgress) onProgress({ done, total: lines.length, label: `配音 ${done + 1}/${lines.length}` });

    const raw = await fetchLine(text, voice, rate, signal);
    let buffer;
    try {
      buffer = await ctx.decodeAudioData(raw.slice(0));
    } catch {
      throw new Error('配音解码失败：' + text.slice(0, 12));
    }
    out.push({ no: s.no, buffer, duration: buffer.duration, voice, speaker: who });
    done++;
  }
  if (onProgress) onProgress({ done, total: lines.length, label: '配音完成' });
  return out;
}
