// 가상 허브 조종 칸 — 포트마다 장치 고르기 · 센서 값, 허브 단추 · 기울기 · 몸짓.
import { L } from '../../i18n';
import { h } from '../../ui/dom';
import type { DeviceState } from '../protocol';
import { PORT_KINDS, type PortKind } from './model';
import type { VirtualHub } from './vhub';

const KIND_NAME: Record<PortKind, [string, string]> = {
  none: ['없음', 'None'], motorM: ['중형 모터', 'Medium motor'], motorL: ['대형 모터', 'Large motor'], motorS: ['소형 모터', 'Small motor'],
  color: ['컬러 센서', 'Color sensor'], distance: ['거리 센서', 'Distance sensor'], force: ['힘 센서', 'Force sensor'],
};
const COLORS: [number, string, string, string][] = [
  [-1, '없음', 'None', 'transparent'], [0, '검정', 'Black', '#111'], [1, '자홍', 'Magenta', '#d946ef'], [2, '보라', 'Purple', '#7c3aed'],
  [3, '파랑', 'Blue', '#2563eb'], [4, '하늘', 'Azure', '#38bdf8'], [5, '청록', 'Turquoise', '#14b8a6'], [6, '초록', 'Green', '#16a34a'],
  [7, '노랑', 'Yellow', '#facc15'], [8, '주황', 'Orange', '#f97316'], [9, '빨강', 'Red', '#dc2626'], [10, '흰색', 'White', '#fff'],
];
export const LIGHT_CSS = (c: number) => (c >= 0 && c <= 10 ? COLORS[c + 1][3] : '#e5e7eb');

export interface VirtualPanel {
  ports: HTMLElement;
  hub: HTMLElement;
  update(st: DeviceState, light: [number, number], kinds: PortKind[]): void;
}

export function virtualPanel(vh: VirtualHub, saveKey: string): VirtualPanel {
  const ports = h('div', { class: 'sp-ports sp-vports' });
  const cells: { kind: PortKind; el: HTMLElement; val: HTMLElement | null }[] = [];
  let kinds: PortKind[] = vh.kinds.slice();
  try {
    const j = localStorage.getItem(saveKey);
    if (j) kinds = (JSON.parse(j) as PortKind[]).map((k) => (PORT_KINDS.includes(k) ? k : 'none'));
  } catch { /* 저장소 없음 */ }
  vh.setKinds(kinds);
  const keep = () => { try { localStorage.setItem(saveKey, JSON.stringify(kinds)); } catch { /* 저장소 없음 */ } };

  function control(p: number, k: PortKind): HTMLElement | null {
    if (k === 'color') {
      const s = h('select', { class: 'sp-vin', 'aria-label': L('센서가 보는 색', 'Color seen') }) as HTMLSelectElement;
      for (const [v, ko, en] of COLORS) s.append(h('option', { value: String(v) }, L(ko, en)));
      s.addEventListener('change', () => vh.sensor(p, { color: +s.value }));
      return s;
    }
    if (k === 'distance' || k === 'force') {
      const max = k === 'distance' ? 200 : 100;
      const r = h('input', { class: 'sp-vin', type: 'range', min: '0', max: String(max), value: k === 'distance' ? String(max) : '0', 'aria-label': k === 'distance' ? L('거리 (cm)', 'Distance (cm)') : L('누른 힘', 'Force') }) as HTMLInputElement;
      r.addEventListener('input', () => vh.sensor(p, k === 'distance' ? { mm: +r.value >= max ? -1 : +r.value * 10 } : { force: +r.value }));
      return r;
    }
    return null;
  }
  function build(p: number, k: PortKind) {
    const sel = h('select', { class: 'sp-vkind', 'aria-label': L(`${'ABCDEF'[p]} 포트 장치`, `Device on port ${'ABCDEF'[p]}`) }) as HTMLSelectElement;
    for (const pk of PORT_KINDS) sel.append(h('option', { value: pk, selected: pk === k }, L(...KIND_NAME[pk])));
    sel.addEventListener('change', () => {
      kinds[p] = sel.value as PortKind;
      vh.setKinds(kinds);
      keep();
      build(p, kinds[p]);
    });
    const val = h('span', { class: 'sp-vval' });
    const ctl = control(p, k);
    const el = h('div', { class: `sp-port sp-vport${k === 'none' ? '' : ' on'}` }, h('div', { class: 'sp-vhead' }, h('b', {}, 'ABCDEF'[p]), sel), h('div', { class: 'sp-vrow' }, ctl, val));
    if (cells[p]) cells[p].el.replaceWith(el);
    else ports.append(el);
    cells[p] = { kind: k, el, val };
  }
  kinds.forEach((k, i) => build(i, k));

  // 허브 단추 · 기울기 · 몸짓
  const btn = (label: string, title: string, b: number) => {
    const e = h('button', { type: 'button', class: 'btn btn-sm btn-ghost sp-vbtn', title }, label);
    const up = () => vh.button(b, false);
    e.addEventListener('pointerdown', () => vh.button(b, true));
    e.addEventListener('pointerup', up);
    e.addEventListener('pointerleave', up);
    return e;
  };
  const light = h('i', { class: 'sp-vlight', title: L('가운데 단추 불', 'Center button light') });
  const tilt: [number, number, number] = [0, 0, 0];
  const tiltIn = (i: number, label: string) => {
    const r = h('input', { type: 'range', min: '-90', max: '90', value: '0', class: 'sp-vtilt', 'aria-label': label, title: label }) as HTMLInputElement;
    const out = h('span', { class: 'sp-vval' }, '0°');
    r.addEventListener('input', () => {
      tilt[i] = +r.value;
      out.textContent = `${r.value}°`;
      vh.tilt([tilt[0], tilt[1], tilt[2]]);
    });
    r.addEventListener('dblclick', () => {
      r.value = '0';
      r.dispatchEvent(new Event('input'));
    });
    return h('label', { class: 'sp-vtl' }, label, ' ', r, out);
  };
  const hub = h('div', { class: 'sp-vhub' },
    btn('◀', L('허브 왼쪽 단추 (누르고 있기)', 'Hub left button (hold)'), 1),
    light,
    btn('▶', L('허브 오른쪽 단추 (누르고 있기)', 'Hub right button (hold)'), 2),
    h('details', { class: 'sp-vmore' },
      h('summary', {}, L('기울이기 · 몸짓', 'Tilt · gestures')),
      tiltIn(0, L('회전', 'Yaw')), tiltIn(1, L('앞뒤', 'Pitch')), tiltIn(2, L('좌우', 'Roll')),
      h('button', { type: 'button', class: 'btn btn-sm btn-ghost', onclick: () => vh.gesture(0) }, L('톡', 'Tap')),
      h('button', { type: 'button', class: 'btn btn-sm btn-ghost', onclick: () => vh.gesture(1) }, L('톡톡', 'Double tap')),
      h('button', { type: 'button', class: 'btn btn-sm btn-ghost', onclick: () => vh.gesture(2) }, L('흔들기', 'Shake')),
    ),
  );

  return {
    ports,
    hub,
    update(st, lt, ks) {
      ks.forEach((k, i) => {
        if (cells[i].kind !== k) {
          kinds[i] = k;
          build(i, k);
          keep();
        }
        const ps = st.ports[i];
        const v = cells[i].val;
        if (!v) return;
        if (ps?.kind === 'motor') v.textContent = `${ps.pos}° · ${ps.speed}%`;
        else if (ps?.kind === 'distance') v.textContent = ps.mm < 0 ? '—' : `${(ps.mm / 10).toFixed(0)} cm`;
        else if (ps?.kind === 'force') v.textContent = `${ps.value}`;
        else v.textContent = '';
      });
      light.style.background = LIGHT_CSS(lt[0]);
    },
  };
}
