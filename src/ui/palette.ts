// 블록 팔레트 — 넣을 블록 고르기(분류 · 찾기). 고르면 onPick(무엇을)
import { allStdBlocks, familyKo, groupKo, modeKo, type StdBlockDef } from '../blocks/registry';
import type { Family } from '../blocks/types';
import type { NewThing } from '../ev3file/edit';
import { FAMILY_COLOR } from './diagram';
import { h } from './dom';

/** 넣지 않는 것(구조에 딸린 것 · 직접 고르는 하드웨어 페이지 등) */
const SKIP_GROUP = new Set(['StartBlock', 'LoopIndex', 'LoopCondition', 'CaseSelector', 'SwitchNonTabbed', 'Wait', 'CommentBlock', 'HWPageManualInput', 'HWPageManualOutput']);

export interface PaletteItem {
  thing: NewThing;
  family: Family;
  group: string;
  label: string;
  mode: string;
}

/** 팔레트에 보일 것 — 흐름(대기 · 반복 · 스위치)은 따로 */
export function paletteItems(): PaletteItem[] {
  const out: PaletteItem[] = [];
  const defs = allStdBlocks();
  const seen = new Set<string>();
  const add = (thing: NewThing, d: StdBlockDef, family: Family, group: string) => {
    const k = thing.kind + ':' + thing.vix;
    if (seen.has(k)) return;
    seen.add(k);
    out.push({ thing, family, group, label: groupKo(d.group), mode: modeKo(d) });
  };
  for (const d of defs) {
    if (SKIP_GROUP.has(d.group)) continue;
    if (d.interface === 'Change') continue;
    if (d.family === 'FlowControl' && d.group !== 'StopBlock' && d.group !== 'Interrupt') continue;
    add({ kind: 'block', vix: d.vix }, d, d.family, d.group);
  }
  // 흐름: 대기
  for (const d of defs) {
    if (d.group === 'Wait' || d.interface === 'Compare' || d.interface === 'Change') add({ kind: 'wait', vix: d.vix }, d, 'FlowControl', 'Wait');
  }
  // 반복
  for (const d of defs) {
    if (d.group === 'LoopCondition' || d.interface === 'Compare') add({ kind: 'loop', vix: d.vix }, d, 'FlowControl', 'LoopCondition');
  }
  // 스위치
  for (const d of defs) {
    if (d.group === 'CaseSelector' || d.interface === 'Compare' || d.interface === 'Selector') add({ kind: 'switch', vix: d.vix }, d, 'FlowControl', 'CaseSelector');
  }
  return out;
}

const FLOW_KO: Record<string, string> = { Wait: '기다리기', LoopCondition: '반복', CaseSelector: '스위치' };
const ORDER: Family[] = ['Action', 'FlowControl', 'Sensor', 'DataOperations', 'Advanced'];

/** 팔레트 창 — 닫으면 null 로 끝 */
export function openPalette(title: string, onPick: (t: NewThing) => void): void {
  const items = paletteItems();
  const q = h('input', { class: 'input input-sm', type: 'search', placeholder: '찾기 (예: 조향, 자이로, 반복)' }) as HTMLInputElement;
  const list = h('div', { class: 'pal-list' });
  const close = () => {
    back.remove();
    document.removeEventListener('keydown', esc, true);
  };
  const esc = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      close();
    }
  };
  const render = () => {
    const s = q.value.trim().toLowerCase();
    list.textContent = '';
    for (const fam of ORDER) {
      const mine = items.filter((it) => it.family === fam && (!s || `${it.label} ${it.mode} ${FLOW_KO[it.group] ?? ''} ${it.thing.vix}`.toLowerCase().includes(s)));
      if (!mine.length) continue;
      list.append(h('h3', { class: 'pal-fam', style: `border-color:${FAMILY_COLOR[fam]}` }, familyKo(fam)));
      // 무리(그룹)마다
      const groups = new Map<string, PaletteItem[]>();
      for (const it of mine) {
        const g = fam === 'FlowControl' ? FLOW_KO[it.group] ?? it.label : it.label;
        if (!groups.has(g)) groups.set(g, []);
        groups.get(g)!.push(it);
      }
      for (const [g, xs] of groups) {
        const row = h('div', { class: 'pal-group' }, h('div', { class: 'pal-gname' }, g));
        const btns = h('div', { class: 'pal-btns' });
        for (const it of xs) {
          const name = fam === 'FlowControl' && it.group !== 'StopBlock' && it.group !== 'Interrupt' ? `${it.label} · ${it.mode}` : it.mode || it.label;
          btns.append(
            h('button', {
              type: 'button',
              class: 'pal-item',
              style: `border-left-color:${FAMILY_COLOR[fam]}`,
              title: it.thing.vix,
              onclick: () => {
                close();
                onPick(it.thing);
              },
            }, name),
          );
        }
        row.append(btns);
        list.append(row);
      }
    }
    if (!list.firstChild) list.append(h('p', { class: 'muted' }, '찾는 블록이 없어요.'));
  };
  q.addEventListener('input', render);
  const box = h('div', { class: 'pal', role: 'dialog', 'aria-label': title },
    h('div', { class: 'pal-head' }, h('b', {}, title), h('button', { type: 'button', class: 'btn btn-sm btn-ghost', onclick: () => close() }, '닫기')),
    q,
    list,
  );
  const back = h('div', { class: 'pal-back' }, box);
  back.addEventListener('click', (e) => {
    if (e.target === back) close();
  });
  document.addEventListener('keydown', esc, true);
  document.body.append(back);
  render();
  q.focus();
}
