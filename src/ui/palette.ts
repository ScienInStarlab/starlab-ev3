// 블록 팔레트 — 넣을 블록 고르기(분류 · 찾기). 고르면 onPick(무엇을)
import { allStdBlocks, familyKo, groupKo, modeKo, type StdBlockDef } from '../blocks/registry';
import { isAddonGroup } from '../blocks/addon';
import type { Family } from '../blocks/types';
import type { NewThing } from '../ev3file/edit';
import { FAMILY_COLOR } from './diagram';
import { h } from './dom';
import { iconSvg } from './icons';
import { L } from '../i18n';

/** 넣지 않는 것(구조에 딸린 것 · 직접 고르는 하드웨어 페이지 등) */
const SKIP_GROUP = new Set(['StartBlock', 'LoopIndex', 'LoopCondition', 'CaseSelector', 'SwitchNonTabbed', 'Wait', 'CommentBlock', 'HWPageManualInput', 'HWPageManualOutput']);

/** 지금 팔레트에서 끌고 있는 것(dragover 중에는 dataTransfer 내용을 못 읽어서) */
export let paletteDrag: NewThing | null = null;
document.addEventListener('dragend', () => {
  paletteDrag = null;
});

/** 팔레트 탭 — 블록 무리 + 추가 블록(다른 회사 · 개인이 만든 것을 한곳에, 블록 색은 원래 무리 그대로) */
export type PaletteTab = Family | 'Addon';
const TAB_COLOR: Record<PaletteTab, string> = { ...FAMILY_COLOR, Addon: '#0f9f8f' };
const tabName = (t: PaletteTab): string => (t === 'Addon' ? L('추가 블록', 'Add-ons') : familyKo(t));

export interface PaletteItem {
  thing: NewThing;
  family: PaletteTab;
  group: string;
  label: string;
  mode: string;
}

/** 팔레트에 보일 것 — 흐름(대기 · 반복 · 스위치)은 따로 */
export function paletteItems(): PaletteItem[] {
  const out: PaletteItem[] = [];
  const defs = allStdBlocks();
  const seen = new Set<string>();
  const add = (thing: NewThing, d: StdBlockDef, family: PaletteTab, group: string) => {
    const k = thing.kind + ':' + thing.vix;
    if (seen.has(k)) return;
    seen.add(k);
    out.push({ thing, family, group, label: groupKo(d.group), mode: modeKo(d) });
  };
  for (const d of defs) {
    if (SKIP_GROUP.has(d.group)) continue;
    if (d.interface === 'Change') continue;
    if (d.family === 'FlowControl' && d.group !== 'StopBlock' && d.group !== 'Interrupt') continue;
    add({ kind: 'block', vix: d.vix }, d, isAddonGroup(d.group) ? 'Addon' : d.family, d.group);
  }
  // 흐름: 시작 블록 하나 더(동시에 실행)
  const st = defs.find((d) => d.group === 'StartBlock');
  if (st) add({ kind: 'start', vix: st.vix }, st, 'FlowControl', 'StartBlock');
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

const FLOW_KO: Record<string, string> = { Wait: L('기다리기', 'Wait'), LoopCondition: L('반복', 'Loop'), CaseSelector: L('스위치', 'Switch') };
const ORDER: PaletteTab[] = ['Action', 'FlowControl', 'Sensor', 'DataOperations', 'Advanced', 'Camera', 'Addon'];

/** 팔레트 창 — 닫으면 null 로 끝 */
export function openPalette(title: string, onPick: (t: NewThing) => void): void {
  const items = paletteItems();
  const q = h('input', { class: 'input input-sm', type: 'search', placeholder: L('찾기 (예: 조향, 자이로, 반복)', 'Search (e.g. steering, gyro, loop)') }) as HTMLInputElement;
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
      list.append(h('h3', { class: 'pal-fam', style: `border-color:${TAB_COLOR[fam]}` }, tabName(fam)));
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
          const name = fam === 'FlowControl' && it.group !== 'StopBlock' && it.group !== 'Interrupt' && it.group !== 'StartBlock' ? `${it.label} · ${it.mode}` : it.mode || it.label;
          btns.append(
            h('button', {
              type: 'button',
              class: 'pal-item',
              style: `border-left-color:${TAB_COLOR[fam]}`,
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
    if (!list.firstChild) list.append(h('p', { class: 'muted' }, L('찾는 블록이 없어요.', 'No matching blocks.')));
  };
  q.addEventListener('input', render);
  const box = h('div', { class: 'pal', role: 'dialog', 'aria-label': title },
    h('div', { class: 'pal-head' }, h('b', {}, title), h('button', { type: 'button', class: 'btn btn-sm btn-ghost', onclick: () => close() }, L('닫기', 'Close'))),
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

// ───────────────────────── 아래쪽 팔레트(EV3 Lab 배치) ─────────────────────────

export interface PaletteTile {
  group: string;
  name: string;
  thing: NewThing;
}

/** 탭 순서 · 탭 안 무리 순서 = EV3 Lab 과 같게 */
export const TABS: { fam: PaletteTab; name: string }[] = [
  { fam: 'Action', name: L('동작', 'Action') },
  { fam: 'FlowControl', name: L('흐름', 'Flow') },
  { fam: 'Sensor', name: L('센서', 'Sensor') },
  { fam: 'DataOperations', name: L('데이터', 'Data') },
  { fam: 'Advanced', name: L('고급', 'Advanced') },
  { fam: 'Camera', name: L('카메라', 'Camera') },
  { fam: 'Addon', name: tabName('Addon') },
  { fam: 'MyBlock', name: L('내 블록', 'My Blocks') },
];

/** 무리를 넣을 때 처음 모드(EV3 Lab 처럼 회전수 · 측정 먼저) */
const FIRST: Record<string, string> = {
  Move: 'MoveDistanceRotations.vix',
  MoveTank: 'MoveTankDistanceRotations.vix',
  Wait: 'TimeCompare.vix',
  LoopCondition: 'StopNever.vix',
  CaseSelector: 'TouchCompare.vix',
};

export function tilesOf(fam: PaletteTab): PaletteTile[] {
  const defs = allStdBlocks().filter((d) => !/^neverUsed/.test(d.vix));
  if (fam === 'FlowControl') {
    const out: PaletteTile[] = [];
    const has = (v: string) => defs.some((d) => d.vix === v);
    // EV3 Lab 처럼 흐름 탭 맨 앞 — 시작 블록을 더 두면 모두 동시에 실행됨
    const st = defs.find((d) => d.group === 'StartBlock');
    if (st) out.push({ group: 'StartBlock', name: groupKo('StartBlock'), thing: { kind: 'start', vix: st.vix } });
    if (has(FIRST.Wait)) out.push({ group: 'Wait', name: groupKo('Wait'), thing: { kind: 'wait', vix: FIRST.Wait } });
    if (has(FIRST.LoopCondition)) out.push({ group: 'LoopCondition', name: groupKo('LoopCondition'), thing: { kind: 'loop', vix: FIRST.LoopCondition } });
    if (has(FIRST.CaseSelector)) out.push({ group: 'CaseSelector', name: L('스위치', 'Switch'), thing: { kind: 'switch', vix: FIRST.CaseSelector } });
    const intr = defs.find((d) => d.group === 'Interrupt');
    if (intr) out.push({ group: 'Interrupt', name: groupKo('Interrupt'), thing: { kind: 'block', vix: intr.vix } });
    return out;
  }
  const groups: string[] = [];
  for (const d of defs) if ((isAddonGroup(d.group) ? 'Addon' : d.family) === fam && !SKIP_GROUP.has(d.group) && d.group !== 'Interrupt' && !groups.includes(d.group)) groups.push(d.group);
  return groups.map((g) => {
    const mine = defs.filter((d) => d.group === g && d.interface !== 'Change');
    const pick = mine.find((d) => d.vix === FIRST[g]) ?? mine.find((d) => /Rotations/.test(d.mode)) ?? mine.find((d) => d.interface === 'Measure' || !d.interface) ?? mine[0];
    return { group: g, name: groupKo(g), thing: { kind: 'block' as const, vix: pick.vix } };
  });
}

/** 타일 그림 색 — 무리 색의 진한 쪽(회색 타일 위) */
const TILE_INK: Record<PaletteTab, string> = {
  Addon: '#0b7468',   Action: '#2b7d33', FlowControl: '#c2730c', Sensor: '#9a7f00', DataOperations: '#b32b25', Advanced: '#1d4f87', Camera: '#6d28d9', MyBlock: '#1f8bb0', Unknown: '#6b7280',
};

export interface PaletteBarOptions {
  /** 누르면 — tile 은 누른 그림(마우스를 따라다닐 모양) */
  onPick(t: NewThing, tile: HTMLElement): void;
  /** 내 블록 탭에 보일 이름들 */
  myBlocks: string[];
  /** 내 블록 이름 → 넣을 것 */
  myThing(name: string): NewThing;
}

/** 프로그램 그림 아래 팔레트 — 색 탭을 누르면 블록 그림 줄, 블록을 누르면 마우스를 따라오고 캔버스를 누르면 그 자리에(EV3 Lab 처럼) · 끌어 놓아도 됨 */
export function paletteBar(o: PaletteBarOptions): HTMLElement {
  const tabsEl = h('div', { class: 'pb-tabs', role: 'tablist' });
  const row = h('div', { class: 'pb-row' });
  const bar = h('div', { class: 'pbar' }, row, tabsEl);
  let cur: PaletteTab = (sessionStorage.getItem('pb-tab') as PaletteTab) || 'Action';
  const show = () => {
    sessionStorage.setItem('pb-tab', cur);
    tabsEl.querySelectorAll('.pb-tab').forEach((t) => t.classList.toggle('on', t.getAttribute('data-fam') === cur));
    row.textContent = '';
    row.style.setProperty('--fc', TAB_COLOR[cur]);
    row.classList.toggle('dark-ink', cur === 'Sensor');
    if (cur === 'MyBlock') {
      if (!o.myBlocks.length) row.append(h('p', { class: 'pb-note' }, L('이 프로젝트에는 내 블록이 없어요.', 'This project has no My Blocks.')));
      for (const n of o.myBlocks) {
        const t = h('button', { type: 'button', class: 'pb-tile', draggable: 'true', title: L(`${n} — 누르면 마우스를 따라와요, 캔버스를 누르면 그 자리에 놓여요(끌어 놓아도 돼요)`, `${n} — click to pick up, then click the canvas to place it (or drag and drop)`) }) as HTMLButtonElement;
        t.innerHTML = iconSvg('MyBlock', TILE_INK.MyBlock, 30);
        t.append(h('span', {}, n));
        const thing = () => o.myThing(n);
        t.addEventListener('click', () => o.onPick(thing(), t));
        t.addEventListener('dragstart', (e) => {
          paletteDrag = thing();
          e.dataTransfer!.setData('application/x-ev3-thing', JSON.stringify(thing()));
          e.dataTransfer!.effectAllowed = 'copy';
        });
        row.append(t);
      }
      return;
    }
    if (cur === 'Camera')
      row.append(h('p', { class: 'pb-note' }, L('Pixy2 · OpenMV 카메라 블록 — 이 웹앱에만 있어요. 넣은 프로그램은 EV3 Lab 에서 열리지 않아요. ', 'Pixy2 and OpenMV camera blocks exist only in this web app; EV3 Lab cannot open a program that uses them. '),
        h('a', { href: import.meta.env.BASE_URL + 'cameras/' + (L('', 'en') ? '?lang=en' : ''), target: '_blank', rel: 'noopener' }, L('연결 안내', 'Setup guide'))));
    for (const tile of tilesOf(cur)) {
      const t = h('button', { type: 'button', class: 'pb-tile', draggable: 'true', title: L(`${tile.name} — 누르면 마우스를 따라와요, 캔버스를 누르면 그 자리에 놓여요(끌어 놓아도 돼요)`, `${tile.name} — click to pick up, then click the canvas to place it (or drag and drop)`) }) as HTMLButtonElement;
      t.innerHTML = iconSvg(tile.group, TILE_INK[cur], 30);
      t.append(h('span', {}, tile.name));
      t.addEventListener('click', () => o.onPick(tile.thing, t));
      t.addEventListener('dragstart', (e) => {
        paletteDrag = tile.thing;
        e.dataTransfer!.setData('application/x-ev3-thing', JSON.stringify(tile.thing));
        e.dataTransfer!.effectAllowed = 'copy';
      });
      row.append(t);
    }
    if (cur === 'Addon')
      row.append(h('p', { class: 'pb-note' }, L('LEGO 기본 블록이 아닌, 따로 설치하던 블록이에요. 넣은 프로그램을 EV3 Lab 에서 열려면 거기에도 그 블록을 가져와야 해요.', 'Add-on blocks that are not part of the standard LEGO set. To open a program that uses them in EV3 Lab, import the same block there too.')));
  };
  for (const tb of TABS) {
    const b = h('button', { type: 'button', class: 'pb-tab', role: 'tab', 'data-fam': tb.fam, style: `--fc:${TAB_COLOR[tb.fam]}`, title: tb.name }) as HTMLButtonElement;
    b.innerHTML = iconSvg(tb.fam === 'Action' ? 'Motor' : tb.fam === 'FlowControl' ? 'LoopCondition' : tb.fam === 'Sensor' ? 'TouchSensor' : tb.fam === 'DataOperations' ? 'Math' : tb.fam === 'Advanced' ? 'FileAccess' : tb.fam === 'Camera' ? 'Pixy2Camera' : tb.fam === 'Addon' ? 'Addon' : 'MyBlock', tb.fam === 'Sensor' ? '#3f3500' : '#fff', 18);
    b.append(h('span', {}, tb.name));
    b.addEventListener('click', () => {
      cur = tb.fam;
      show();
    });
    tabsEl.append(b);
  }
  show();
  return bar;
}
