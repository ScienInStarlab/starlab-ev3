// 포트 뷰 — 머리줄 'CoBricks' 옆에 8칸 한 줄(모터 A~D · 센서 1~4, 2026-12-23 사용자). 예전엔 EV3 Lab 처럼 프로젝트 화면 오른쪽 아래. 브릭이 연결돼 있으면 모터 A~D · 센서 1~4 의 장치와 값을 되풀이해 읽음.
import { isConnected, type PortState } from '../protocol/brick';
import { DEVICES, deviceName, isMotor, showValue } from '../protocol/devices';
import { TYPE } from '../protocol/brick';
import { brick, disconnect, onBrick } from './connection';
import { add, h, put } from './dom';
import { iconSvg } from './icons';
import { popover } from './popover';
import { L } from '../i18n';

const LABEL = ['1', '2', '3', '4', 'A', 'B', 'C', 'D'];
/** 위 줄 모터 A~D, 아래 줄 센서 1~4 (EV3 Lab 포트 뷰 배치) */
const ORDER = [4, 5, 6, 7, 0, 1, 2, 3];

const ICON: Record<number, string> = {
  [TYPE.NXT_TOUCH]: 'TouchSensor',
  [TYPE.TOUCH]: 'TouchSensor',
  [TYPE.NXT_LIGHT]: 'ColorSensor',
  [TYPE.NXT_COLOR]: 'ColorSensor',
  [TYPE.COLOR]: 'ColorSensor',
  [TYPE.NXT_SOUND]: 'SoundSensor',
  [TYPE.NXT_ULTRASONIC]: 'UltrasonicSensor',
  [TYPE.ULTRASONIC]: 'UltrasonicSensor',
  [TYPE.NXT_TEMP]: 'TemperatureSensor',
  [TYPE.GYRO]: 'Gyro',
  [TYPE.IR]: 'InfraredSensor',
  [TYPE.LARGE_MOTOR]: 'Motor',
  [TYPE.MEDIUM_MOTOR]: 'MediumMotor',
  [TYPE.ENERGY]: 'EnergyMeter',
};

export function deviceIcon(type: number): string | null {
  return ICON[type] ?? null;
}

export interface PortPanelOptions {
  toast(msg: string): void;
  /** 머리줄에 한 줄로(값 아래 모드 이름 · 안내 글은 말풍선으로) */
  bar?: boolean;
}

/** 붙여 넣을 요소 — 화면에서 빠지면 저절로 멈춤 */
export function portPanel(o: PortPanelOptions): HTMLElement {
  const el = h('section', { class: 'pp' + (o.bar ? ' pp-bar' : ''), 'aria-label': L('포트 뷰', 'Port View') });
  // 데이지체인 — 브릭 1 = 연결한 브릭, 2~4 = USB 케이블로 이은 브릭
  let layer = 0;
  const layerSel = h('select', { class: 'input input-sm pp-layer', 'aria-label': L('데이지체인 브릭 고르기', 'Choose daisy-chained brick'), title: L('데이지체인으로 이은 브릭의 포트도 볼 수 있어요', 'You can also view ports of daisy-chained bricks') },
    ...[0, 1, 2, 3].map((l) => h('option', { value: String(l) }, L(`브릭 ${l + 1}`, `Brick ${l + 1}`))),
  ) as HTMLSelectElement;
  const head = h('div', { class: 'pp-head' }, h('b', {}, L('포트 뷰', 'Port View')), layerSel);
  const grid = h('div', { class: 'pp-grid' });
  const note = h('p', { class: 'pp-note' });
  el.append(head, grid, note);

  const cells: { el: HTMLElement; key: string }[] = [];
  for (const i of ORDER) {
    const c = h('button', { type: 'button', class: 'pp-cell off' + (i >= 4 ? ' motor' : '') });
    cells[i] = { el: c, key: '' };
    grid.append(c);
  }
  const pending: (number | undefined)[] = [];
  const last: PortState[] = [];

  const draw = (p: PortState) => {
    const c = cells[p.index];
    last[p.index] = p;
    const on = isConnected(p.type);
    const key = `${p.type}:${p.mode}`;
    if (c.key !== key) {
      c.key = key;
      c.el.classList.toggle('off', !on);
      const ic = on ? deviceIcon(p.type) : null;
      const md = DEVICES[p.type]?.modes.find((m) => m.mode === p.mode);
      c.el.innerHTML = '';
      add(c.el,
        h('span', { class: 'pp-no' }, LABEL[p.index]),
        h('span', { class: 'pp-ic' }),
        h('span', { class: 'pp-v' }),
        h('span', { class: 'pp-m' }, on ? md?.label ?? deviceName(p.type) : deviceName(p.type)),
      );
      if (ic) (c.el.querySelector('.pp-ic') as HTMLElement).innerHTML = iconSvg(ic, 'currentColor', 22);
      c.el.title = `${L(`${LABEL[p.index]}번 포트`, `Port ${LABEL[p.index]}`)} · ${deviceName(p.type)}${md ? ' · ' + md.label : ''}${on && (DEVICES[p.type]?.modes.length ?? 0) > 1 ? L('\n누르면 모드를 바꿔요', '\nClick to change mode') : ''}`;
    }
    const v = showValue(p.type, p.mode, p.value);
    const pv = c.el.querySelector('.pp-v') as HTMLElement;
    pv.textContent = on ? `${v.text}${v.unit && v.unit !== '%' ? ' ' : ''}${v.unit}` : '';
    pv.style.boxShadow = v.color ? `inset 0 -5px 0 ${v.color}` : '';
  };

  // 칸을 누르면 모드 고르기
  ORDER.forEach((i) => {
    cells[i].el.addEventListener('click', () => {
      const p = last[i];
      const dev = p && DEVICES[p.type];
      if (!p || !isConnected(p.type) || !dev || dev.modes.length < 2) return;
      let close = () => {};
      const body = h('div', {},
        h('div', { class: 'pop-title' }, L(`${LABEL[i]}번 · ${dev.name}`, `Port ${LABEL[i]} · ${dev.name}`)),
        h('div', { class: 'pop-modes' }, ...dev.modes.map((m) =>
          h('button', {
            type: 'button',
            class: 'pop-mode' + (m.mode === p.mode ? ' on' : ''),
            onclick: () => {
              pending[i] = m.mode;
              close();
            },
          }, m.label + (m.unit ? ` (${m.unit})` : '')))),
        isMotor(p.type) ? null : h('p', { class: 'pop-hint' }, L('프로그램이 도는 중이면 프로그램이 쓰는 모드도 바뀔 수 있어요', 'If a program is running, this may also change the mode it uses')),
      );
      close = popover(cells[i].el.getBoundingClientRect(), body, 'pop-list');
    });
  });

  let alive = true;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let fails = 0;
  let running = false;

  const idle = () => {
    const msg = L('브릭을 연결하면 포트마다 꽂힌 모터 · 센서와 값이 보여요.', 'Connect a brick to see the motors, sensors and values on each port.');
    put(note, msg);
    grid.title = msg;
    for (const i of ORDER) {
      cells[i].key = '';
      draw({ index: i, type: TYPE.NONE, mode: 0, value: null });
      cells[i].el.classList.add('off');
      (cells[i].el.querySelector('.pp-m') as HTMLElement).textContent = '';
    }
    el.classList.add('idle');
  };

  const loop = async () => {
    if (!alive || running) return;
    if (!el.isConnected) {
      // 화면에서 빠지면 끝 — 붙기 전에는 잠깐 기다림
      timer = setTimeout(loop, 500);
      return;
    }
    const b = brick();
    if (!b) return idle();
    if (document.hidden) {
      timer = setTimeout(loop, 1000);
      return;
    }
    running = true;
    const every = b.t.kind === 'bt' ? 500 : 250;
    try {
      const modes = pending.slice();
      pending.length = 0;
      const want = layer;
      const ps = await b.ports(modes, want);
      if (!alive) return;
      if (want !== layer) {
        timer = setTimeout(loop, 0);
        return;
      }
      el.classList.remove('idle');
      put(note);
      grid.title = '';
      ps.forEach(draw);
      fails = 0;
      timer = setTimeout(loop, every);
    } catch (e) {
      if (++fails >= (b.t.kind === 'bt' ? 5 : 3)) {
        const why = L(`브릭이 ${fails}번 연달아 대답하지 않았어요 (${(e as Error).message})`, `The brick did not respond ${fails} times in a row (${(e as Error).message})`);
        o.toast(L('연결을 끊었어요. ', 'Disconnected. ') + why);
        disconnect(why);
      } else timer = setTimeout(loop, every * 2);
    } finally {
      running = false;
    }
  };

  let seen = false;
  const off = onBrick(() => {
    if (seen && !el.isConnected) return stop();
    clearTimeout(timer);
    loop();
  });
  const stop = () => {
    alive = false;
    clearTimeout(timer);
    off();
  };
  // 화면에서 빠지면 멈춤
  const watch = setInterval(() => {
    if (el.isConnected) seen = true;
    else if (seen) {
      clearInterval(watch);
      stop();
    }
  }, 2000);
  layerSel.addEventListener('change', () => {
    layer = Number(layerSel.value);
    for (const c of cells) c.key = '';
    pending.length = 0;
    clearTimeout(timer);
    loop();
  });
  idle();
  loop();
  return el;
}
