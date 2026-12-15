// 블록 위에서 바로 고르는 작은 창 — EV3 Lab 처럼 값 칸 · 포트 · 모드를 누르면 그 자리에 뜸
import type { ParamView } from '../blocks/format';
import { groupKo, modeKo, type StdBlockDef } from '../blocks/registry';
import type { Term } from '../model/types';
import { h, put } from './dom';
import { iconSvg } from './icons';
import { colorSetEditor, editKind, portOptions } from './param-edit';
import { L } from '../i18n';

export const SWATCH: Record<string, string> = {
  없음: 'transparent', '색 없음': 'transparent', 검정: '#111827', 파랑: '#1d4ed8', 초록: '#16a34a', 노랑: '#facc15', 빨강: '#dc2626', 흰색: '#ffffff', 갈색: '#8b5a2b',
  주황: '#f97316',
  // 영어 화면의 색 이름
  None: 'transparent', 'No color': 'transparent', Black: '#111827', Blue: '#1d4ed8', Green: '#16a34a', Yellow: '#facc15', Red: '#dc2626', White: '#ffffff', Brown: '#8b5a2b',
  Orange: '#f97316',
};

let closeCur: (() => void) | null = null;

export function closePopover() {
  closeCur?.();
}

/** anchor(화면 좌표) 아래에 띄움 — 밖을 누르거나 Esc 면 닫힘 */
export function popover(anchor: DOMRect, body: HTMLElement, cls = ''): () => void {
  closeCur?.();
  const box = h('div', { class: 'pop ' + cls, role: 'dialog' }, body);
  document.body.append(box);
  const place = () => {
    const r = box.getBoundingClientRect();
    let x = anchor.left + anchor.width / 2 - r.width / 2;
    let y = anchor.bottom + 6;
    if (y + r.height > innerHeight - 8) y = Math.max(8, anchor.top - r.height - 6);
    x = Math.max(8, Math.min(innerWidth - r.width - 8, x));
    box.style.left = `${x + scrollX}px`;
    box.style.top = `${y + scrollY}px`;
  };
  place();
  const out = (e: Event) => {
    if (!box.contains(e.target as Node)) close();
  };
  const esc = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      close();
    }
  };
  const close = () => {
    box.remove();
    document.removeEventListener('pointerdown', out, true);
    document.removeEventListener('keydown', esc, true);
    window.removeEventListener('resize', close);
    if (closeCur === close) closeCur = null;
  };
  setTimeout(() => document.addEventListener('pointerdown', out, true), 0);
  document.addEventListener('keydown', esc, true);
  window.addEventListener('resize', close);
  closeCur = close;
  return close;
}

function tryChange(onChange: (v: string) => void, v: string): boolean {
  try {
    onChange(v);
    return true;
  } catch (e) {
    alert((e as Error).message);
    return false;
  }
}

/** 값 칸 — 숫자(슬라이더 · 키패드) · 고르기 · 글자 */
export function valuePopover(anchor: DOMRect, pv: ParamView, term: Term, onChange: (v: string) => void): boolean {
  const k = editKind(pv, term);
  if (!k) return false;
  const raw = term.value!;
  const head = h('div', { class: 'pop-title' }, pv.label);
  if (k.k === 'colorset') {
    // 체크할 때마다 바로 바뀜 — 여러 개 고르고 밖을 누르거나 '확인'으로 닫음
    let close = () => {};
    const ed = colorSetEditor(raw, (v) => tryChange(onChange, v));
    close = popover(anchor, h('div', {}, head, h('p', { class: 'pop-hint' }, L('여러 색을 체크할 수 있어요', 'You can check several colors')), ed,
      h('div', { class: 'cset-ok' }, h('button', { type: 'button', class: 'btn btn-sm', onclick: () => close() }, L('확인', 'OK')))), 'pop-list');
    return true;
  }
  if (k.k === 'list') {
    let close = () => {};
    const grid = h('div', { class: 'pop-opts' + (k.colors ? ' colors' : '') }, ...k.opts.map(([v, l]) =>
      h('button', {
        type: 'button',
        class: 'pop-opt' + (v === raw ? ' on' : ''),
        onclick: () => {
          if (v === raw || tryChange(onChange, v)) close();
        },
      }, k.colors ? h('i', { class: 'sw', style: `background:${SWATCH[l] ?? '#ccc'}` }) : null, l),
    ));
    close = popover(anchor, h('div', {}, head, grid), 'pop-list');
    return true;
  }
  if (k.k === 'num') {
    const inp = h('input', { class: 'input input-sm pop-num', type: 'number', step: k.int ? '1' : 'any', value: raw }) as HTMLInputElement;
    if (k.min !== undefined) inp.min = String(k.min);
    if (k.max !== undefined) inp.max = String(k.max);
    const fix = (s: string): string | null => {
      if (s.trim() === '' || !Number.isFinite(Number(s))) return null;
      let x = Number(s);
      if (k.min !== undefined && x < k.min) x = k.min;
      if (k.max !== undefined && x > k.max) x = k.max;
      if (k.int) x = Math.round(x);
      return String(x);
    };
    let last = raw;
    const apply = (s: string) => {
      const v = fix(s);
      if (v === null) {
        inp.value = last;
        return;
      }
      inp.value = v;
      if (v !== last && tryChange(onChange, v)) last = v;
    };
    const kids: (HTMLElement | null)[] = [head];
    let slider: HTMLInputElement | null = null;
    if (k.min !== undefined && k.max !== undefined && k.max - k.min <= 2000) {
      slider = h('input', { type: 'range', class: 'pop-range', min: String(k.min), max: String(k.max), step: k.int || k.max - k.min >= 20 ? '1' : 'any', value: raw }) as HTMLInputElement;
      slider.addEventListener('input', () => (inp.value = slider!.value));
      slider.addEventListener('change', () => apply(slider!.value));
      kids.push(h('div', { class: 'pop-rng' }, h('span', {}, String(k.min)), slider, h('span', {}, String(k.max))));
    }
    // 키패드
    let fresh = true;
    inp.addEventListener('input', () => (fresh = false));
    const key = (t: string) => {
      if (fresh && /^[0-9.]$/.test(t)) inp.value = '';
      fresh = false;
      if (t === '⌫') inp.value = inp.value.slice(0, -1);
      else if (t === '±') inp.value = inp.value.startsWith('-') ? inp.value.slice(1) : '-' + inp.value;
      else if (t === 'C') inp.value = '';
      else inp.value += t;
    };
    const pad = h('div', { class: 'pop-pad' }, ...['7', '8', '9', '⌫', '4', '5', '6', 'C', '1', '2', '3', '±', '0', '.'].map((t) =>
      h('button', { type: 'button', onclick: () => key(t) }, t)),
      h('button', { type: 'button', class: 'ok', onclick: () => { apply(inp.value); close(); } }, L('확인', 'OK')),
    );
    inp.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') {
        apply(inp.value);
        close();
      }
    });
    inp.addEventListener('change', () => {
      apply(inp.value);
      if (slider) slider.value = inp.value;
    });
    kids.push(inp, pad);
    const close = popover(anchor, h('div', {}, ...kids), 'pop-numbox');
    inp.focus();
    inp.select();
    return true;
  }
  const inp = h('input', { class: 'input input-sm', type: 'text', value: raw }) as HTMLInputElement;
  const close = popover(anchor, h('div', {}, head, inp, h('p', { class: 'pop-hint' }, L('Enter 로 확인', 'Press Enter to apply'))), 'pop-text');
  inp.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') {
      if (inp.value === raw || tryChange(onChange, inp.value)) close();
    }
  });
  inp.focus();
  inp.select();
  return true;
}

/** 포트 — A B C D / 1 2 3 4 / 두 모터(왼쪽 · 오른쪽) */
export function portPopover(anchor: DOMRect, raw: string, onChange: (v: string) => void): boolean {
  if (!portOptions(raw)) return false;
  const mm = raw.match(/^(\d+)\.(.+)$/)!;
  let layer = mm[1];
  let port = mm[2];
  let close = () => {};
  const body = h('div', {});
  const draw = () => {
    const pair = port.match(/^([A-D])\+([A-D])$/);
    const bricks = h('div', { class: 'pop-ports pop-bricks', title: L('데이지체인 — 1번 = 연결한 브릭, 2~4번 = USB 케이블로 이은 브릭', 'Daisy chain — 1 = connected brick, 2–4 = bricks linked by USB cable') },
      h('span', { class: 'pop-side' }, L('브릭', 'Brick')),
      ...'1234'.split('').map((l) => h('button', {
        type: 'button',
        class: 'pop-port' + (l === layer ? ' on' : ''),
        onclick: () => {
          if (l === layer) return;
          if (tryChange(onChange, `${l}.${port}`)) {
            layer = l;
            draw();
          }
        },
      }, l)));
    const pick = (v: string) => tryChange(onChange, `${layer}.${v}`);
    if (pair) {
      // 두 모터 — 왼쪽 · 오른쪽 따로 고름
      let a = pair[1], b = pair[2];
      const row = (which: 'a' | 'b') => h('div', { class: 'pop-ports' }, h('span', { class: 'pop-side' }, which === 'a' ? L('왼쪽', 'Left') : L('오른쪽', 'Right')), ...'ABCD'.split('').map((p) =>
        h('button', {
          type: 'button',
          class: 'pop-port' + ((which === 'a' ? a : b) === p ? ' on' : ''),
          disabled: (which === 'a' ? b : a) === p,
          onclick: () => {
            const na = which === 'a' ? p : a, nb = which === 'b' ? p : b;
            if (pick(`${na}+${nb}`)) {
              a = na;
              b = nb;
              port = `${a}+${b}`;
              close();
            }
          },
        }, p)));
      put(body, h('div', { class: 'pop-title' }, L('모터 포트', 'Motor ports')), bricks, row('a'), row('b'));
      return;
    }
    const list = /^[1-4]$/.test(port) ? '1234' : 'ABCD';
    put(body, h('div', { class: 'pop-title' }, L('포트', 'Port')), bricks, h('div', { class: 'pop-ports' }, h('span', { class: 'pop-side' }, L('포트', 'Port')), ...list.split('').map((p) =>
      h('button', {
        type: 'button',
        class: 'pop-port' + (p === port ? ' on' : ''),
        onclick: () => {
          if (p === port || pick(p)) close();
        },
      }, p))));
  };
  draw();
  close = popover(anchor, body, 'pop-portbox');
  return true;
}

const IFACE_KO: Record<string, string> = { Measure: L('측정', 'Measure'), Compare: L('비교', 'Compare'), Change: L('바뀜', 'Change'), Update: L('바꾸기', 'Update'), Selector: L('측정', 'Measure'), MultiMeasure: L('측정', 'Measure'), MultiMeasureSlice: L('측정', 'Measure') };

/** 모드 — 무리가 여럿이면(대기 · 반복 · 스위치) 왼쪽에 무리, 오른쪽에 그 무리의 모드 */
export function modePopover(anchor: DOMRect, choices: StdBlockDef[], current: string, onPick: (vix: string) => void): boolean {
  if (!choices.length) return false;
  const groups: string[] = [];
  for (const d of choices) if (!groups.includes(d.group)) groups.push(d.group);
  const cur = choices.find((d) => d.vix === current);
  let gNow = cur?.group ?? groups[0];
  let close = () => {};
  const right = h('div', { class: 'pop-modes' });
  const showModes = () => {
    right.textContent = '';
    const mine = choices.filter((d) => d.group === gNow);
    const sec = (d: StdBlockDef) => (d.interface ? IFACE_KO[d.interface] ?? d.interface : '');
    const secs: string[] = [];
    for (const d of mine) if (!secs.includes(sec(d))) secs.push(sec(d));
    for (const f of secs) {
      if (secs.length > 1) right.append(h('div', { class: 'pop-sec' }, f || L('그 밖', 'Other')));
      for (const d of mine.filter((x) => sec(x) === f))
        right.append(h('button', {
          type: 'button',
          class: 'pop-mode' + (d.vix === current ? ' on' : ''),
          title: d.vix,
          onclick: () => {
            close();
            if (d.vix !== current) onPick(d.vix);
          },
        }, modeKo(d)));
    }
  };
  const body = h('div', { class: 'pop-modewrap' });
  if (groups.length > 1) {
    const left = h('div', { class: 'pop-groups' });
    for (const g of groups) {
      const b = h('button', { type: 'button', class: 'pop-group' + (g === gNow ? ' on' : '') }) as HTMLButtonElement;
      b.innerHTML = iconSvg(g, 'currentColor', 18);
      b.append(groupKo(g));
      const pick = () => {
        gNow = g;
        left.querySelectorAll('.pop-group').forEach((x) => x.classList.toggle('on', x === b));
        showModes();
      };
      b.addEventListener('click', pick);
      b.addEventListener('pointerenter', pick);
      left.append(b);
    }
    body.append(left);
  }
  body.append(right);
  showModes();
  close = popover(anchor, h('div', {}, h('div', { class: 'pop-title' }, L('모드', 'Mode')), body), 'pop-modebox');
  return true;
}

/** 변수 이름 — 그 꼴의 변수 목록에서 고르거나 새 변수를 추가 */
export function varPopover(anchor: DOMRect, names: string[], current: string, onPick: (name: string) => void, onAdd: (name: string) => void): boolean {
  let close = () => {};
  const inp = h('input', { type: 'text', class: 'input input-sm', maxlength: '40', placeholder: L('새 변수 이름', 'New variable name'), 'aria-label': L('새 변수 이름', 'New variable name') }) as HTMLInputElement;
  const add = () => {
    const v = inp.value.trim();
    if (!v) return inp.focus();
    if (tryChange(onAdd, v)) close();
  };
  inp.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') add();
    e.stopPropagation();
  });
  const body = h('div', {},
    h('div', { class: 'pop-title' }, L('변수', 'Variable')),
    names.length
      ? h('div', { class: 'pop-vars' }, ...names.map((n) => h('button', {
          type: 'button',
          class: 'pop-var' + (n === current ? ' on' : ''),
          onclick: () => {
            if (n === current || tryChange(onPick, n)) close();
          },
        }, n)))
      : h('p', { class: 'pop-empty' }, L('아직 이 꼴의 변수가 없어요', 'No variables of this type yet')),
    h('div', { class: 'pop-varadd' }, inp, h('button', { type: 'button', class: 'btn btn-sm', onclick: add }, L('＋ 추가', '＋ Add'))),
  );
  close = popover(anchor, body, 'pop-varbox');
  if (!names.length) inp.focus();
  return true;
}
