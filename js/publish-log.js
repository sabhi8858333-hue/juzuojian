/**
 * 作品发布记录（网络发表与传播数据佐证）。
 *
 * 一手依据：
 *   1) 第九届全国大学生网络文化节工作方案（教思政厅函〔2026〕25 号，2026-11-20）：
 *      「上传作品须附网络传播数据及相关佐证材料」；作品须在抖音、哔哩哔哩、
 *      微博、微信公众号、视频号、小红书等平台发表。
 *   2) 福建省第九届全省大学生网络文化节通知（闽委教思〔2026〕19 号）：
 *      作品原则上须为 2025-10-15 起至提交截止日期间在网络上发表的作品，
 *      且提交后保持公开可见。
 *
 * 产品铁律（不可违背）：
 *   - 数字全部由学生本人从各平台后台**如实抄录**；工具不联网抓取、不生成、
 *     不估算、不替用户判断作品是否发表。
 *   - 截图原件由学生自行留档；这里只记文件名，不读取、不上传文件。
 *   - 本模块是纯函数，不碰 DOM 与 IndexedDB，便于单测；持久化在声明页完成。
 *   - 页面文案不出现赛事/评委字样（AGENTS.md 4.4），只讲「作品发到哪、反响如何」。
 */

export const PLATFORMS = [
  '抖音', '哔哩哔哩', '微博', '微信公众号', '微信视频号', '小红书', '其他'
];

/** 空值显示破折号，0 保留为 0（0 次浏览也是真实数据，不能被当成没填）。 */
function val(v) {
  if (v === undefined || v === null || String(v).trim() === '') return '—';
  return String(v).trim();
}

/**
 * 把发布记录转成 Markdown 章节，交给 buildEvidencePack 拼进过程材料包。
 * @param {Array} rows 发布记录数组（来源：meta.publishLog:v1）
 * @returns {string} 章节文本（含标题）
 */
export function publishLogToMarkdown(rows) {
  const list = Array.isArray(rows) ? rows : [];
  const head = [
    '## 六、网络发表与传播数据',
    '',
    '> 本节数字由本人从各平台后台手动抄录，工具不联网抓取、不生成、不估算；',
    '> 截图原件由本人自行留档，此处只记文件名。发布与否、数据真伪由本人负责。',
    ''
  ];

  if (!list.length) {
    return [
      ...head,
      '（尚未填写。作品发表后，把平台链接与后台数据如实抄进来，导出的材料包会自动带上这一节。）',
      ''
    ].join('\n');
  }

  const body = list.map((r, i) => [
    `${i + 1}. 平台：${val(r.platform)}`,
    `   - 作品链接：${val(r.url)}`,
    `   - 发表时间：${val(r.publishedAt)}`,
    `   - 浏览/播放：${val(r.views)} ｜ 点赞：${val(r.likes)} ｜ 评论：${val(r.comments)} ｜ 转发/分享：${val(r.shares)}`,
    `   - 数据抄录时间：${val(r.capturedAt)}`,
    `   - 截图留档：${val(r.shotFile)}`,
    r.note ? `   - 备注：${String(r.note).trim()}` : null
  ].filter(Boolean).join('\n'));

  return [...head, ...body, ''].join('\n');
}
