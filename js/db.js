/**
 * 本地数据库（IndexedDB）。
 * 所有数据只写在这台电脑的浏览器里，不经过任何服务器。
 */

const DB_NAME = 'script-studio';
const DB_VERSION = 3;

export const STORES = [
  'meta',        // 设置、草稿等键值
  'scripts',     // 剧本
  'materials',   // 素材
  'todos',       // 今日计划
  'memos',       // 快速备忘
  'polishDocs',  // 润色稿
  'storyboards', // 分镜表
  'imports',     // 导入的外部材料及其识别结果
  'annotations'  // 精读批注（v3 新增）
];

let _db = null;

function open() {
  if (_db) return Promise.resolve(_db);
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) {
      reject(new Error('这个浏览器不支持本地数据库，请换用 Chrome / Edge'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const d = req.result;
      for (const name of STORES) {
        if (!d.objectStoreNames.contains(name)) {
          d.createObjectStore(name, { keyPath: 'id' });
        }
      }
    };
    // 另一个标签页还开着旧版本时，升级会被挡住。与其让界面一直停在"正在打开"，不如说清楚。
    req.onblocked = () => {
      reject(new Error('数据库正在被另一个标签页占用。请关掉其它打开着剧作间的标签页，再刷新这一页。'));
    };
    req.onsuccess = () => {
      _db = req.result;
      // 别的标签页要升级数据库时，这边主动让出连接，避免把对方卡死
      _db.onversionchange = () => {
        try { _db.close(); } catch { /* ignore */ }
        _db = null;
      };
      resolve(_db);
    };
    req.onerror = () => reject(req.error);
  });
}

function run(store, mode, fn) {
  return open().then(d => new Promise((resolve, reject) => {
    let t;
    try { t = d.transaction(store, mode); } catch (e) { reject(e); return; }
    const os = t.objectStore(store);
    let req;
    try { req = fn(os); } catch (e) { reject(e); return; }
    t.oncomplete = () => resolve(req && 'result' in req ? req.result : undefined);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  }));
}

export function all(store) {
  return run(store, 'readonly', os => os.getAll()).then(v => v || []);
}

export function get(store, id) {
  return run(store, 'readonly', os => os.get(id));
}

export function put(store, obj) {
  return run(store, 'readwrite', os => os.put(obj));
}

export function del(store, id) {
  return run(store, 'readwrite', os => os.delete(id));
}

export function clear(store) {
  return run(store, 'readwrite', os => os.clear());
}

export function putMany(store, arr) {
  return open().then(d => new Promise((resolve, reject) => {
    const t = d.transaction(store, 'readwrite');
    const os = t.objectStore(store);
    arr.forEach(o => os.put(o));
    t.oncomplete = () => resolve(true);
    t.onerror = () => reject(t.error);
  }));
}

export async function clearEverything() {
  for (const s of STORES) await clear(s);
}
