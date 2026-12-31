/**
 * 实拍素材（B-roll）：从免版权素材站找真实拍摄的片段，替代"AI 画一张再推拉"。
 *
 * 为什么值得做：
 *   AI 出图再怎么也画不出"真事"的质感——雨点砸在铁皮上、人群的虚焦、车窗外的灯流。
 *   这些镜头本来就不需要特定演员，素材站上有免费商用的实拍片段，质量比免费出图高一个档，
 *   而且不用等、不花钱。MoneyPrinterTurbo / OpenMontage 走的都是这条路。
 *
 * 为什么不是万能的：
 *   素材站里的人是"别人"。同一场戏如果一半是 AI 画的林晚、一半是素材站的陌生女生，
 *   观众立刻出戏。所以默认只在"画面里没有人"的镜头上用，人物镜仍然 AI 画。
 *
 * 网络事实（2026-10 实测）：
 *   Pexels 的 API 在 videos.pexels.com 上能通；但相当一部分文件挂在 player.vimeo.com，
 *   国内直接超时。所以挑片段时只认可达的 CDN，宁可少几段也不给一个下不动的链接。
 */
import { state } from './store.js';

export const STOCK_SOURCES = [
  {
    id: 'pexels',
    name: 'Pexels（免费商用 · 不用署名）',
    note: '注册一个免费 Key 就能用，200 次/小时；素材可商用、不用署名（署名更好看）'
  }
];

/**
 * 中文场景词 → 素材站认的英文关键词。按词长倒序匹配，长词优先（"地铁车厢"压过"地铁"）。
 * 只收短剧 / 生活流里高频出现的场景，收起人名、抽象词——那些搜不到东西。
 */
const WORDS = [
  ['地铁车厢', 'subway train interior'], ['地铁站', 'subway station'], ['地铁', 'subway train'],
  ['公交车', 'city bus'], ['出租车', 'taxi cab'], ['火车站', 'train station'], ['站台', 'train platform'],
  ['街头', 'city street'], ['街道', 'street'], ['小巷', 'narrow alley'], ['马路', 'road'],
  ['天桥', 'pedestrian bridge'], ['立交', 'highway interchange'], ['车流', 'traffic'], ['高速', 'highway'],
  ['雨夜', 'rainy night street'], ['雨', 'rain'], ['下雪', 'snowfall'], ['雪地', 'snow field'],
  ['雾', 'fog'], ['霓虹', 'neon lights'], ['路灯', 'street lamp'], ['烟花', 'fireworks'],
  ['夜晚', 'night'], ['夜景', 'city night lights'], ['黄昏', 'dusk'], ['清晨', 'early morning'],
  ['日出', 'sunrise'], ['日落', 'sunset'], ['夕阳', 'sunset sky'], ['天空', 'sky'], ['云', 'clouds'],
  ['海边', 'ocean waves'], ['海浪', 'sea waves'], ['沙滩', 'beach'], ['湖', 'lake'], ['河', 'river'],
  ['山', 'mountains'], ['森林', 'forest'], ['树林', 'trees'], ['田野', 'field'], ['草地', 'grass field'],
  ['城市', 'city skyline'], ['高楼', 'skyscraper'], ['楼顶', 'rooftop'], ['天台', 'rooftop'],
  ['教室', 'classroom'], ['学校', 'school'], ['操场', 'playground'], ['图书馆', 'library'],
  ['宿舍', 'dormitory room'], ['办公室', 'office'], ['会议室', 'meeting room'], ['写字楼', 'office building'],
  ['医院', 'hospital'], ['病房', 'hospital room'], ['走廊', 'corridor'],
  ['厨房', 'kitchen'], ['客厅', 'living room'], ['卧室', 'bedroom'], ['浴室', 'bathroom'],
  ['阳台', 'balcony'], ['餐桌', 'dining table'], ['沙发', 'sofa'], ['床', 'bed'],
  ['咖啡店', 'cafe'], ['咖啡', 'coffee cup'], ['酒吧', 'bar'], ['餐厅', 'restaurant'],
  ['便利店', 'convenience store'], ['超市', 'supermarket'], ['菜市场', 'market'], ['商场', 'shopping mall'],
  ['电梯', 'elevator'], ['楼梯', 'stairs'], ['车库', 'parking garage'], ['停车场', 'parking lot'],
  ['窗户', 'window'], ['窗帘', 'curtain'], ['镜子', 'mirror'], ['门口', 'doorway'], ['门', 'door'],
  ['手机', 'smartphone'], ['电脑', 'laptop'], ['键盘', 'keyboard'], ['书', 'books'],
  ['信', 'letter'], ['钥匙', 'keys'], ['照片', 'photograph'], ['手表', 'watch'],
  ['杯子', 'cup'], ['香烟', 'cigarette'], ['酒杯', 'wine glass'], ['花', 'flowers'],
  ['雨伞', 'umbrella'], ['行李箱', 'suitcase'], ['背包', 'backpack'], ['自行车', 'bicycle'],
  ['汽车', 'car'], ['火车', 'train'], ['飞机', 'airplane'], ['船', 'boat'],
  ['人群', 'crowd of people'], ['脚步', 'walking feet'], ['手', 'hands closeup'], ['拥抱', 'hugging'],
  ['篝火', 'campfire'], ['早餐', 'breakfast table'], ['面条', 'noodles'], ['做饭', 'cooking'],
  ['洗衣机', 'washing machine'], ['搬家', 'moving boxes'], ['空房', 'empty room']
].sort((a, b) => (b[0].length - a[0].length) || (b[1].length - a[1].length));

/** 这些词出现时说明画面里"有人"，实拍会对不上脸 */
// 注意 `(?<!其)`：不排除的话，"其他""其它"会被当成"画面里有人"，
// 而这两个词在分镜描述里相当常见（"其他人都走了"其实也确实有人，这里只放过"其他"）。
const PEOPLE_HINT = /(?<!其)[他她]|男主|女主|主角|老人|小孩|孩子|男人|女人|少年|少女|群人|大家/;

/**
 * 从一镜的描述里抽英文关键词。
 * 返回 '' 表示这一镜没什么可搜的具体东西（纯情绪、纯人物动作），调用方应该退回 AI 画。
 */
export function stockKeywords(shot) {
  if (!shot) return '';
  const text = [shot.space, shot.visual, shot.light].filter(Boolean).join(' ').trim();
  if (!text) return '';
  const hits = [];
  for (const [zh, en] of WORDS) {
    if (!text.includes(zh)) continue;
    // 已经抓到一个更具体的，就别再叠一个更泛的（"地铁车厢里"不该同时要 subway 和 train interior）
    if (hits.some(h => en.includes(h) || h.includes(en))) continue;
    hits.push(en);
    if (hits.length >= 2) break;   // 词太多，素材站基本搜不出东西
  }
  if (!hits.length) {
    // 没有具体物体，就按内景/外景给一个安全的大词；再没有就放弃
    if (/外景|室外|街|路/.test(text)) return 'city street';
    if (/内景|室内|屋|房|室/.test(text)) return 'indoor room';
    return '';
  }
  return hits.join(' ');
}

/**
 * 这一镜该不该用实拍。
 * 有人物出场 → 不用（素材站的人是别人，换脸就穿帮）。
 * 没人物、又有具体场景词 → 用。
 */
export function shouldUseStock(shot, cast = []) {
  if (!shot) return { ok: false, why: '没有这一镜' };
  const text = [shot.space, shot.visual, shot.line].filter(Boolean).join(' ');
  const names = (cast || []).map(c => String((c && c.name) || '').trim()).filter(n => n.length >= 1);
  const who = names.find(n => text.includes(n));
  if (who) return { ok: false, why: `这镜有「${who}」出场，素材站里的人对不上脸` };
  if (PEOPLE_HINT.test(text)) return { ok: false, why: '这镜画面里有人' };
  const kw = stockKeywords(shot);
  if (!kw) return { ok: false, why: '这镜没有可以搜的具体场景' };
  return { ok: true, why: kw, keywords: kw };
}

/** 从一条 Pexels 结果里挑最合适的一个文件 */
function bestFile(v, vertical) {
  // 域名白名单在服务端做（那边才知道这台机器能不能连上 vimeo），
  // 这里再拦一次只会把服务端已经滤好的结果又滤空——之前就踩过这个坑。
  const files = (v.video_files || []).filter(f =>
    f && /^https?:\/\//i.test(String(f.link || '')) && /video\/mp4/.test(String(f.file_type || 'video/mp4')));
  if (!files.length) return null;
  const wantTall = !!vertical;
  const scored = files.map(f => {
    const w = Number(f.width) || 0;
    const h = Number(f.height) || 0;
    let s = 0;
    // 竖屏要 h>w，横屏要 w>h；反了直接重罚
    const tall = h > w;
    s -= tall === wantTall ? 0 : 120;
    // 目标宽度 1280：太小糊，太大下载慢（4K 一段能到 40MB）
    const long = Math.max(w, h);
    s -= Math.abs(long - 1280) / 20;
    return { f, s };
  }).sort((a, b) => b.s - a.s);
  return scored[0].f;
}

/**
 * 从搜索结果里挑一段：优先能下、比例对、时长够这一镜用、宽度接近 1280。
 * 返回 { url, preview, width, height, duration, credit } 或 null。
 */
export function pickStockClips(items, opts = {}, n = 3) {
  const vertical = !!opts.vertical;
  const seconds = Number(opts.seconds) || 4;
  const list = Array.isArray(items) ? items : [];
  const ranked = [];
  for (const v of list) {
    const f = bestFile(v, vertical);
    if (!f) continue;
    const dur = Number(v.duration) || 0;
    // 比这一镜还短太多的不要（会停在最后一帧）；太长也无所谓，合成时会裁
    if (dur && dur < Math.min(3, seconds)) continue;
    let score = 0;
    score += Math.min(dur, seconds * 4) / Math.max(1, seconds);   // 够长最好
    score -= Math.abs((Number(f.width) || 0) - (vertical ? 720 : 1280)) / 200;
    // id 决定本地缓存文件名：同一个文件重跑不许再下一遍，所以必须稳定
    const pid = String(v.id || '').replace(/\D/g, '') || 'x';
    ranked.push({
      score,
      clip: {
        id: 'px' + pid + '-' + (Number(f.width) || 0) + 'x' + (Number(f.height) || 0),
        url: f.link,
        preview: v.image || '',
        width: Number(f.width) || 0,
        height: Number(f.height) || 0,
        duration: dur,
        credit: {
          name: (v.user && v.user.name) || '',
          url: (v.user && v.user.url) || v.url || ''
        }
      }
    });
  }
  return ranked.sort((a, b) => b.score - a.score).slice(0, Math.max(1, n)).map(r => r.clip);
}

/**
 * 挑一段。
 * 实际下载时应该用 pickStockClips 拿前几名逐个试：首选那段所在的 CDN
 * 在这台机器上未必连得通，试下一个总比直接放弃、退回 AI 画要好。
 */
export function pickStockClip(items, opts = {}) {
  return pickStockClips(items, opts, 1)[0] || null;
}

export function stockKey() {
  return String((state.settings && state.settings.stockKey) || '').trim();
}

/** 搜素材。没有 Key 时抛一句人话，调用方据此提示"去免费注册" */
export async function searchStock({ q, vertical, perPage = 12, signal } = {}) {
  const key = stockKey();
  if (!key) throw new Error('还没填 Pexels Key（免费注册，见设置页）');
  const query = String(q || '').trim();
  if (!query) return [];
  const u = new URL('/api/stock', location.origin);
  u.searchParams.set('q', query);
  u.searchParams.set('orientation', vertical ? 'portrait' : 'landscape');
  u.searchParams.set('perPage', String(perPage));
  const r = await fetch(u, {
    headers: { 'X-Studio-Stock-Key': key },
    cache: 'no-store',
    signal
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j.error && j.error.message) || ('素材站返回 ' + r.status));
  return j.items || [];
}

/** 把远端片段变成同源的本地地址（服务端负责下载和缓存，顺带解决画布被标脏） */
export function stockLocalUrl(clip) {
  if (!clip || !clip.url) return '';
  const id = String(clip.id || '').replace(/[^A-Za-z0-9_-]/g, '');
  if (!id) return '';
  return '/api/stockfile?id=' + encodeURIComponent(id) + '&u=' + encodeURIComponent(clip.url);
}
