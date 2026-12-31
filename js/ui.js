/**
 * 界面小工具：选择器、转义、提示条、模态框、格式化。
 */

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

export function esc(str) {
  return String(str == null ? '' : str).replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

export function uid(prefix = 'id') {
  return prefix + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

/* ---------- 提示 ---------- */
export function toast(msg, type = 'info') {
  const wrap = document.getElementById('toastWrap');
  if (!wrap) return;

  // 同一条消息不重复堆：连续点两次不该出现两条一样的
  for (const old of wrap.querySelectorAll('.toast')) {
    if (old.textContent === msg) old.remove();
  }
  // 最多留两条。三条以上会往上长，把页面底部的操作按钮盖住。
  const alive = [...wrap.querySelectorAll('.toast')];
  if (alive.length >= 2) {
    alive.slice(0, alive.length - 1).forEach(x => x.remove());
  }

  const el = document.createElement('div');
  el.className = 'toast ' + type;
  el.textContent = msg;
  wrap.appendChild(el);
  requestAnimationFrame(() => el.classList.add('in'));
  setTimeout(() => {
    el.classList.remove('in');
    setTimeout(() => el.remove(), 220);
  }, 2800);
}

/* ---------- 模态框 ---------- */
export function openModal({ title, body, footer = '', width = 520, onMount }) {
  const root = document.getElementById('modalRoot');
  const mask = document.createElement('div');
  mask.className = 'modal-mask';
  mask.innerHTML = `
    <div class="modal" style="width:${width}px">
      <div class="modal-head">
        <h3>${esc(title)}</h3>
        <button class="btn-icon" data-close aria-label="关闭">✕</button>
      </div>
      <div class="modal-body">${body}</div>
      ${footer ? `<div class="modal-foot">${footer}</div>` : ''}
    </div>`;
  root.appendChild(mask);
  requestAnimationFrame(() => mask.classList.add('in'));

  // 泄漏修复（安全审计 P2-6）：以前 keydown 只在按 Escape 时解绑，
  // 用点 ✕ / 点遮罩关闭的话，document 上的这个监听会一直留着——
  // 每开一个弹窗就漏一个。现在统一在 close() 里解绑。
  const close = () => {
    document.removeEventListener('keydown', onKey);
    mask.classList.remove('in');
    setTimeout(() => mask.remove(), 180);
  };
  mask.addEventListener('click', e => {
    if (e.target === mask || e.target.closest('[data-close]')) close();
  });
  const onKey = e => {
    if (e.key === 'Escape') close();
  };
  document.addEventListener('keydown', onKey);
  // 有的调用方会直接把 mask 从 DOM 上摘掉（如历史面板"只留一个"），
  // 走这个口子才能把 keydown 一并解绑，而不是绕过 close() 造成泄漏。
  mask.__studioClose = close;

  if (onMount) onMount(mask, close);
  return { el: mask, close };
}

export function confirmDialog({ title = '确认', message, confirmText = '确定', danger = false }) {
  return new Promise(resolve => {
    openModal({
      title,
      width: 420,
      body: `<div style="font-size:13.5px;line-height:1.8;color:var(--ink-2)">${esc(message)}</div>`,
      footer: `<button class="btn" data-close>取消</button>
               <button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-ok>${esc(confirmText)}</button>`,
      onMount: (mask, close) => {
        mask.querySelector('[data-ok]').addEventListener('click', () => { close(); resolve(true); });
        mask.addEventListener('click', e => {
          if (e.target.closest('[data-close]')) resolve(false);
        });
      }
    });
  });
}

/* ---------- 其他 ---------- */
export function debounce(fn, ms = 400) {
  let timer = null;
  const wrapped = (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), ms);
  };
  wrapped.flush = (...args) => { clearTimeout(timer); fn(...args); };
  return wrapped;
}

export function todayKey(d = new Date()) {
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function fmtDate(ts, withTime = false) {
  if (!ts) return '';
  const d = new Date(ts);
  const p = n => String(n).padStart(2, '0');
  const base = `${d.getMonth() + 1}月${d.getDate()}日`;
  return withTime ? `${base} ${p(d.getHours())}:${p(d.getMinutes())}` : base;
}

export function relTime(ts) {
  const diff = Date.now() - ts;
  if (diff < 60e3) return '刚刚';
  if (diff < 3600e3) return Math.floor(diff / 60e3) + ' 分钟前';
  if (diff < 86400e3) return Math.floor(diff / 3600e3) + ' 小时前';
  if (diff < 7 * 86400e3) return Math.floor(diff / 86400e3) + ' 天前';
  return fmtDate(ts);
}

export function download(filename, content, mime = 'text/plain;charset=utf-8') {
  const blob = content instanceof Blob ? content : new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    toast('已复制到剪贴板', 'ok');
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); toast('已复制到剪切板', 'ok'); }
    catch { toast('复制失败，请手动选中复制', 'err'); }
    ta.remove();
  }
}

export function pickFile(accept = '.json') {
  return new Promise(resolve => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.onchange = () => {
      const file = input.files && input.files[0];
      if (!file) return resolve(null);
      const reader = new FileReader();
      reader.onload = () => resolve({ name: file.name, text: String(reader.result) });
      reader.onerror = () => resolve(null);
      reader.readAsText(file, 'utf-8');
    };
    input.click();
  });
}

export function greeting() {
  const h = new Date().getHours();
  if (h < 5) return '还没睡';
  if (h < 9) return '早上好';
  if (h < 12) return '上午好';
  if (h < 14) return '中午好';
  if (h < 18) return '下午好';
  if (h < 23) return '晚上好';
  return '夜深了';
}

export function wordCount(text) {
  if (!text) return 0;
  return String(text).replace(/\s/g, '').length;
}
