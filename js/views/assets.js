/**
 * 素材：素材库 + 材料导入。
 *
 * 导入完的东西本来就落进素材库，分两个导航反而要来回切。
 * 合成一页后：库里有东西就翻，没有就当场导。
 */
import * as library from './library.js';
import * as imports from './imports.js';
import * as mintai from './mintai.js';
import { mountHub } from '../hub.js';

export const TITLE = '素材';
export const SUBTITLE = '写的时候能直接翻、直接引用的东西';

const TABS = [
  { id: 'library', label: '素材库', view: library, sub: library.SUBTITLE },
  { id: 'mintai', label: '闽台库', view: mintai, sub: mintai.SUBTITLE },
  { id: 'imports', label: '导入', view: imports, sub: imports.SUBTITLE }
];

const pick = tab => TABS.find(t => t.id === tab) || TABS[0];

export function titleFor(tab) {
  return '素材 · ' + pick(tab).label;
}

export function subtitleFor(tab) {
  return pick(tab).sub || SUBTITLE;
}

export function mount(root, ctx) {
  return mountHub(root, {
    base: 'assets',
    tabs: TABS,
    tab: ctx && ctx.tab
  });
}
