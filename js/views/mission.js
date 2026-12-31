/**
 * 我们的使命——剧作间的初心页。
 *
 * 这不是营销页：每一句话都是产品已经做到的事。
 * "让天赋不再是门票"——写代码的人曾被这样说，所以有了这个 App。
 */
import { esc } from '../ui.js';

export const TITLE = '我们的使命';
export const SUBTITLE = '让天赋不再是门票';

export function mount(root) {
  root.innerHTML = `
  <div style="max-width:760px">
    <section class="card">
      <div class="card-b" style="padding:26px 22px">
        <div style="font-size:24px;font-weight:800;line-height:1.5;letter-spacing:0.02em">
          让天赋，不再是门票。
        </div>
        <div style="margin-top:16px;line-height:2;color:var(--fg-soft,#555)">
          有人说，写好剧本需要天赋。有人因为这句话，放下了笔。<br/>
          我们不同意。<br/>
          我们相信：每一个想把灵感变成故事的人，都值得一个不嘲笑他的工具——
          一个<b>不代他写，而教他写</b>的工具；一个把大导演的经验拆成七维诊断，
          把行业黑话翻译成人话，把「你不行」变成「这里可以再改一改」的工具。
        </div>
        <div style="margin-top:20px;border-left:3px solid var(--accent,#888);padding-left:14px;line-height:2">
          剧作间诞生于一个真实的故事：一位影视编导专业的学生，曾被评价"没有天赋，不适合这条路"。
          他没有放下笔，而是写出了这个 App。<br/>
          <b>它存在的意义，就是证明：天赋可以被方法替代，灵感可以被技术接住。</b>
        </div>
      </div>
    </section>

    <section class="card">
      <div class="card-h"><div class="card-t">三个承诺</div><span class="small muted">每一条都是已上线的功能，不是口号</span></div>
      <div class="card-b">
        ${[
          ['🎭 不代写，只教写', 'AI 不替你完成作品——它做三件更难的事：七维诊断（主题立意/叙事结构/人物/台词/视听语言/节奏/记忆点）逐维给出理由、告诉你原句怎么改更好、以及把八位大师的方法论（Field 三幕、McKee、契诃夫潜台词、海明威冰山等）拆成可对照的写作参考。'],
          ['🔒 灵感属于你自己', '本地优先架构：剧本、素材、成长档案全部存在你自己的设备里。没有账号，没有上传，没有服务器。你的第一版手稿永远在你手上。'],
          ['🆓 创作没有门槛', '零配置免费 AI 通道：不用注册、不用充值、不用懂 API——打开就能用。工具面前，人人平等。']
        ].map(x => `
          <div style="display:flex;gap:12px;margin-bottom:14px">
            <div style="font-size:20px">${x[0].split(' ')[0]}</div>
            <div><b>${esc(x[0].split(' ').slice(1).join(' '))}</b>
            <div class="small" style="margin-top:3px;line-height:1.8;color:var(--fg-soft,#555)">${esc(x[1])}</div></div>
          </div>`).join('')}
      </div>
    </section>

    <section class="card">
      <div class="card-h"><div class="card-t">装到手机和电脑上（像 App 一样）</div><span class="small muted">免费，无广告，不占多少空间</span></div>
      <div class="card-b">
        <div style="display:flex;gap:12px;margin-bottom:12px">
          <div style="font-size:20px;flex:none">📱</div>
          <div><b>手机版</b>
            <div class="small" style="margin-top:3px;line-height:1.8;color:var(--fg-soft,#555)">用手机浏览器（iPhone 用 Safari / 安卓用 Chrome）打开本页 → 菜单里点「<b>添加到主屏幕</b>」→ 桌面出现剧作间图标，打开就是全屏 App，离线也能看已下载的内容。</div></div>
        </div>
        <div style="display:flex;gap:12px">
          <div style="font-size:20px;flex:none">💻</div>
          <div><b>电脑版</b>
            <div class="small" style="margin-top:3px;line-height:1.8;color:var(--fg-soft,#555)">双击桌面「<b>启动剧作间.bat</b>」一键启动（本地版，数据在本机）；或浏览器打开本页后，地址栏右侧点「安装」图标 → 桌面快捷方式，独立窗口全屏运行。</div></div>
        </div>
      </div>
    </section>

    <section class="card">
      <div class="card-h"><div class="card-t">它已经能陪你走到哪一步</div></div>
      <div class="card-b">
        ${[
          ['灵感', '1040+ 创意脑洞库 · 灵感骰子只做手法级原创改写'],
          ['剧本', '续写/润色/精读 · 七维诊断 · 八位大师方法论'],
          ['分镜', '剧本自动拆分镜 · 分镜评分 · 导演风格库'],
          ['课堂', '作业中心：教师布置→学生提交→批改评分→成长档案，全程离线']
        ].map((x, i) => `
          <div style="display:flex;align-items:center;gap:12px;margin-bottom:10px">
            <div style="width:30px;height:30px;border-radius:50%;background:var(--accent,#888);color:#fff;display:flex;align-items:center;justify-content:center;font-weight:700;flex:none">${i + 1}</div>
            <div><b>${x[0]}</b><span class="small muted"> — ${esc(x[1])}</span></div>
          </div>`).join('')}
        <div class="small muted" style="margin-top:8px">从一句话灵感，到可以开机拍摄的完整剧本——中间的每一步，都有工具接住你。</div>
      </div>
    </section>

    <div class="small muted" style="text-align:center;margin:16px 0 30px">
      剧作间 · 本地优先的 AI 剧本创作工作台 · 数据只存在本机浏览器
    </div>
  </div>`;
  return { unmount() { /* 静态页 */ } };
}
