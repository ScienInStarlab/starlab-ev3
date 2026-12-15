// 4-1 값 고치기 — 블록 파라미터마다 알맞은 입력(숫자 · 참/거짓 · 고르기 · 포트 · 글자)
import type { ParamView } from '../blocks/format';
import type { Term } from '../model/types';
import { h } from './dom';
import { L } from '../i18n';

export type Opt = [value: string, label: string];

export const COLORS = [L('없음', 'None'), L('검정', 'Black'), L('파랑', 'Blue'), L('초록', 'Green'), L('노랑', 'Yellow'), L('빨강', 'Red'), L('흰색', 'White'), L('갈색', 'Brown')];
const LISTS: Record<string, Opt[]> = {
  'Brake At End': [['True', L('브레이크', 'Brake')], ['False', L('멈추지 않고 풀기', 'Coast')]],
  'Pressed, Released or Bumped': [['0', L('놓음', 'Released')], ['1', L('눌림', 'Pressed')], ['2', L('눌렀다 뗌', 'Bumped')]],
  'Play Type': [['0', L('끝까지 기다리기', 'Wait until done')], ['1', L('한 번', 'Play once')], ['2', L('반복', 'Repeat')]],
};
const CMP: Opt[] = ['=', '≠', '>', '≥', '<', '≤'].map((s, i) => [String(i), s]);
const LED: Opt[] = [['0', L('초록', 'Green')], ['1', L('주황', 'Orange')], ['2', L('빨강', 'Red')]];

/** 포트 값 '1.B+C' · '1.A' · '1.3' → 고를 수 있는 값들 — 데이지체인 브릭 1~4 모두(1번 = 연결한 브릭) */
export function portOptions(v: string): Opt[] | null {
  const m = v.match(/^(\d+)\.(.+)$/);
  if (!m) return null;
  const p = m[2];
  const out: Opt[] = [];
  for (const layer of ['1', '2', '3', '4']) {
    const pre = layer === '1' ? '' : L(`브릭${layer} `, `Brick${layer} `);
    if (/^[1-4]$/.test(p)) for (const x of '1234') out.push([`${layer}.${x}`, `${pre}${x}`]);
    else if (/^[A-D]$/.test(p)) for (const x of 'ABCD') out.push([`${layer}.${x}`, `${pre}${x}`]);
    else if (/^[A-D]\+[A-D]$/.test(p)) {
      for (const a of 'ABCD') for (const b of 'ABCD') if (a !== b) out.push([`${layer}.${a}+${b}`, `${pre}${a}+${b}`]);
    } else return null;
  }
  return out;
}

function isPort(name: string, directive?: string): boolean {
  return /^(MotorPort|Ports|Port)$/.test(name) || (!!directive && /Port/.test(directive));
}

export type EditKind =
  | { k: 'list'; opts: Opt[]; colors?: boolean }
  | { k: 'num'; min?: number; max?: number; int: boolean }
  | { k: 'text' };

/** 이 칸을 어떻게 고르나 — 와이어 · 고칠 수 없는 칸은 null */
export function editKind(pv: ParamView, term: Term): EditKind | null {
  if (pv.dir !== 'in' || pv.wired || term.value === undefined || !term.param) return null;
  const raw = term.value;
  if (/Wired/.test(raw)) return null;
  const name = pv.def?.name ?? term.id;
  let opts: Opt[] | null = null;
  let colors = false;
  if (isPort(name, pv.def?.directive)) opts = portOptions(raw);
  else if (LISTS[name]) opts = LISTS[name];
  else if (/^Comparison/.test(name) && /^\d$/.test(raw)) opts = CMP;
  else if (name === 'Color' && /^\d$/.test(raw)) {
    opts = term.type === 'Int32' ? LED : COLORS.map((c, i) => [String(i), c]);
    colors = term.type !== 'Int32';
  } else if (term.type === 'Boolean' || raw === 'True' || raw === 'False') opts = [['True', L('참', 'True')], ['False', L('거짓', 'False')]];
  if (opts) {
    if (!opts.some((o) => o[0] === raw)) opts = [[raw, raw], ...opts];
    return { k: 'list', opts, colors };
  }
  if (/^(Single|Int32|Double|Int16|UInt8|Int8|UInt32)$/.test(term.type) && /^-?\d*\.?\d+(e-?\d+)?$/i.test(raw)) {
    const mn = pv.def?.min !== undefined ? Number(pv.def.min) : undefined;
    const mx = pv.def?.max !== undefined ? Number(pv.def.max) : undefined;
    return { k: 'num', min: Number.isFinite(mn) ? mn : undefined, max: Number.isFinite(mx) ? mx : undefined, int: /Int/.test(term.type) };
  }
  return { k: 'text' };
}

export function isPortName(name: string, directive?: string): boolean {
  return isPort(name, directive);
}

export interface ParamEditor {
  el: HTMLElement;
}

/**
 * 파라미터 입력 하나. onChange(새 값) 가 던지면 원래 값으로 되돌림.
 * 와이어로 받는 값 · 바꿀 수 없는 값은 null (글만 보임).
 */
export function paramEditor(pv: ParamView, term: Term, onChange: (v: string) => void): HTMLElement | null {
  if (pv.dir !== 'in' || pv.wired || term.value === undefined || !term.param) return null;
  const raw = term.value;
  if (/^Wired_/.test(raw) || /Wired/.test(raw)) return null;
  const commit = (el: HTMLInputElement | HTMLSelectElement, v: string) => {
    if (v === term.value) return;
    const prev = term.value!;
    try {
      onChange(v);
    } catch (e) {
      el.value = prev;
      alert((e as Error).message);
    }
  };

  const kind = editKind(pv, term);
  if (!kind) return null;
  const opts: Opt[] | null = kind.k === 'list' ? kind.opts : null;
  if (opts) {
    const sel = h('select', { class: 'input input-sm pe' }, ...opts.map(([v, l]) => h('option', { value: v, selected: v === raw }, l)));
    sel.addEventListener('change', () => commit(sel, sel.value));
    return sel;
  }

  const numeric = kind.k === 'num';
  const inp = h('input', { class: 'input input-sm pe', type: numeric ? 'number' : 'text', value: raw, step: 'any' }) as HTMLInputElement;
  if (numeric) {
    if (pv.def?.min !== undefined) inp.min = pv.def.min;
    if (pv.def?.max !== undefined) inp.max = pv.def.max;
  }
  const done = () => {
    let v = inp.value;
    if (numeric) {
      if (v.trim() === '' || !Number.isFinite(Number(v))) {
        inp.value = term.value!;
        return;
      }
      let x = Number(v);
      if (inp.min !== '' && x < Number(inp.min)) x = Number(inp.min);
      if (inp.max !== '' && x > Number(inp.max)) x = Number(inp.max);
      // 정수 칸은 정수로
      if (/Int/.test(term.type)) x = Math.round(x);
      v = String(x);
      inp.value = v;
    }
    commit(inp, v);
  };
  inp.addEventListener('change', done);
  inp.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') inp.blur();
    if (e.key === 'Escape') {
      inp.value = term.value!;
      inp.blur();
    }
    e.stopPropagation();
  });
  return inp;
}
