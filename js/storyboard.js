/**
 * 剧本 → 分镜 的纯解析逻辑。
 * 不碰 DOM、不碰存储，单独抽出来是为了能直接跑单元测试。
 */

const CN_NUM = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 };

export function toNum(s) {
  s = String(s).trim();
  if (/^[0-9]+$/.test(s)) return Number(s);
  if (s === '十') return 10;
  if (s.length === 1) return CN_NUM[s] || 0;
  if (s[0] === '十') return 10 + (CN_NUM[s[1]] || 0);
  if (s[1] === '十') return (CN_NUM[s[0]] || 0) * 10 + (CN_NUM[s[2]] || 0);
  return CN_NUM[s[0]] || 0;
}

/** 识别「场1 内景 咖啡馆 日」「第2场 外景 街道 夜」这类场次行 */
export function sceneHead(line) {
  let m = line.match(/^\s*[【\[]?\s*第\s*([0-9]{1,3}|[一二三四五六七八九十]{1,3})\s*场\s*[】\]]?\s*(.*)$/);
  if (m) return { no: toNum(m[1]), rest: m[2].trim() };
  m = line.match(/^\s*[【\[]?\s*场\s*([0-9]{1,3})\s*[】\]]?\s*(.*)$/);
  if (m) return { no: Number(m[1]), rest: m[2].trim() };
  return null;
}

const NAME_BLOCK = /[他她它我你的了着过把被让给和与跟就都也很不没在是有推走站看拿转坐跑打开关喊问说笑想要带点扔摔抓抱拉拽踢捶]/;
const SKIP_NAMES = new Set(['旁白', '字幕', '画外音', '画外', '众人', '所有人', '全体', '系统', '注', '提示', '镜头']);

function trimSpeechVerb(name) {
  return name.replace(/(说道|说|道|问道|问|答道|答|喊道|喊|叫道|叫|笑道|笑|低声道|沉声道)$/u, '');
}

/** 先把整篇里出现过的角色名收集起来，避免把"他推开门"误判成人名 */
export function collectNames(text) {
  const counts = new Map();
  const declared = new Set();

  for (const line of text.split(/\r?\n/)) {
    const info = line.match(/^\s*【\s*(?:人物|出场人物|角色)\s*】(.*)$/);
    if (info) {
      info[1].split(/[、,，\s/]+/).filter(Boolean).forEach(n => declared.add(n.trim()));
      continue;
    }
    const m = line.match(/^\s*([^\s：:（）()【】\[\]]{1,8})\s*(?:（[^）]{0,14}）|\([^)]{0,14}\))?\s*[：:]\s*\S/);
    if (!m) continue;
    const name = trimSpeechVerb(m[1]);
    if (!name || name.length > 6) continue;
    if (SKIP_NAMES.has(name)) continue;
    if (NAME_BLOCK.test(name)) continue;
    counts.set(name, (counts.get(name) || 0) + 1);
  }

  const names = new Set(declared);
  for (const [n, c] of counts) {
    if (c >= 1) names.add(n);
  }
  return names;
}

export function asDialogue(line, names) {
  const m = line.match(/^\s*([^\s：:（）()【】\[\]]{1,8})\s*(?:（([^）]{0,20})）|\(([^)]{0,20})\))?\s*[：:]\s*(.+)$/);
  if (!m) return null;
  const who = trimSpeechVerb(m[1]);
  if (!who || !names.has(who)) return null;

  let tone = (m[2] || m[3] || '').trim();
  let text = m[4].trim();

  // 我们给模型的格式是「角色名：（情绪）台词」，情绪在冒号后面，这里要单独剥出来
  const after = text.match(/^[（(]([^）)]{0,20})[）)]\s*([\s\S]*)$/);
  if (after) {
    if (!tone) tone = after[1].trim();
    text = after[2].trim();
  }

  return { who, tone, line: text };
}

const ACTION_WORDS = /推|拉|走|跑|转身|站起|坐下|摔|砸|扔|抓|抱|关|打开|拿|递|拽|踢|拍|指|跪|扑|躲|退|冲|掏/;
const EMO_WORDS = /[！!]|哭|吼|喊|颤|咬牙|冷笑|愣|怔|泪|攥|发抖|崩|忍|沉默|盯|瞪着/;
const ENV_WORDS = /^(天色|夜色|晨|黄昏|雨|风|街|走廊|房间|屋里|窗外|镜头)/;

/**
 * 把剧本正文拆成镜头数组。
 * @param {string} text 剧本正文
 * @param {number} wps 台词语速（字/秒）
 */
export function buildShots(text, wps) {
  const lines = String(text || '').split(/\r?\n/);
  const names = collectNames(text);
  const scenes = [];
  let cur = null;

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    const sh = sceneHead(line);
    if (sh) {
      cur = { no: sh.no || scenes.length + 1, head: sh.rest, beats: [] };
      scenes.push(cur);
      continue;
    }
    if (!cur) { cur = { no: 1, head: '', beats: [] }; scenes.push(cur); }
    // 【人物】xxx、【字幕】xxx 这类标注行不是戏，跳过
    if (/^【[^】]*】/.test(line)) continue;
    const d = asDialogue(line, names);
    if (d) cur.beats.push({ type: 'dialogue', ...d });
    else cur.beats.push({ type: 'action', text: line });
  }

  if (!scenes.length) return [];

  const shots = [];
  let no = 1;
  const speed = Math.max(2, Number(wps) || 4.5);

  for (const sc of scenes) {
    const label = '场' + sc.no;
    const head = sc.head || '';
    const hasLoc = /内景|外景/.test(head);

    shots.push({
      no: no++,
      scene: label,
      size: '全景',
      camera: '固定',
      visual: (hasLoc ? head : (head || '场景交代')) + '（定场）',
      line: '',
      dur: 4,
      note: '定场镜头'
    });

    for (const b of sc.beats) {
      if (b.type === 'dialogue') {
        const emo = EMO_WORDS.test(b.line) || EMO_WORDS.test(b.tone);
        const long = b.line.length > 34;
        shots.push({
          no: no++,
          scene: label,
          size: emo ? '特写' : (long ? '近景' : '中近景'),
          camera: emo ? '推近' : '固定',
          visual: b.tone ? `${b.who}（${b.tone}）` : b.who,
          line: b.line,
          dur: Math.max(2, Math.ceil(b.line.replace(/\s/g, '').length / speed)),
          note: emo ? '情绪点' : '对白'
        });
      } else {
        const t = b.text;
        if (ENV_WORDS.test(t)) {
          shots.push({ no: no++, scene: label, size: '全景', camera: '摇', visual: t, line: '', dur: 3, note: '空镜' });
          continue;
        }
        const act = ACTION_WORDS.test(t);
        shots.push({
          no: no++,
          scene: label,
          size: act ? '中景' : '中近景',
          camera: act ? '跟拍' : '固定',
          visual: t,
          line: '',
          dur: Math.min(6, Math.max(2, Math.ceil(t.length / 7))),
          note: act ? '动作' : '过渡'
        });
      }
    }
  }

  return shots;
}

export function totalDur(shots) {
  return (shots || []).reduce((sum, s) => sum + (Number(s.dur) || 0), 0);
}

export function durLabel(sec) {
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return m ? `${m} 分 ${s} 秒` : `${s} 秒`;
}

export function shotsToText(shots) {
  const head = '镜号\t场次\t景别\t运镜\t画面内容\t台词\t音效\t转场\t时长';
  const rows = (shots || []).map(s => [s.no, s.scene, s.size, s.camera || '', s.visual, s.line, s.sound || '', s.transition || '', s.dur].join('\t'));
  return [head, ...rows].join('\n');
}

export function shotsToCsv(shots) {
  const rows = [['镜号', '场次', '景别', '运镜', '画面内容', '台词', '音效', '转场', '时长(秒)', '备注']];
  (shots || []).forEach(s => rows.push([
    s.no, s.scene, s.size, s.camera || '', s.visual, s.line,
    s.sound || '', s.transition || '', s.dur, s.note || ''
  ]));
  return rows.map(r => r.map(c => `"${String(c == null ? '' : c).replace(/"/g, '""')}"`).join(',')).join('\r\n');
}

/** 按新语速重算带台词镜头的时长 */
export function reDuration(shots, wps) {
  const speed = Math.max(2, Number(wps) || 4.5);
  (shots || []).forEach(s => {
    if (s.line && s.line.trim()) {
      s.dur = Math.max(2, Math.ceil(s.line.replace(/\s/g, '').length / speed));
    }
  });
  return shots;
}
