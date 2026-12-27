// 스파이크 프라임 화면 — 허브 두 대를 나란히, 하나씩 USB 또는 블루투스로 연결해 따로 실행
import { L } from '../i18n';
import { h, put } from '../ui/dom';
import { SpikeHub, spikeSupport } from './hub';
import type { DeviceState, PortState } from './protocol';
import './spike.css';

const SAMPLE = `from hub import light_matrix, sound
import runloop

async def main():
    light_matrix.write('Hi')
    await sound.beep(440, 300)
    print('Hello SPIKE!')

runloop.run(main())
`;

const PORTS = 'ABCDEF';
const COLORS_KO = ['검정', '자홍', '보라', '파랑', '하늘', '청록', '초록', '노랑', '주황', '빨강', '흰색'];
const COLORS_EN = ['black', 'magenta', 'violet', 'blue', 'azure', 'turquoise', 'green', 'yellow', 'orange', 'red', 'white'];
const MOTOR: Record<number, [string, string]> = { 0x30: ['중형 모터', 'Medium motor'], 0x31: ['대형 모터', 'Large motor'], 0x41: ['소형 모터', 'Small motor'] };

function portText(p: PortState | undefined): string {
  if (!p) return '—';
  switch (p.kind) {
    case 'motor': {
      const n = MOTOR[p.type];
      return `${n ? L(n[0], n[1]) : L('모터', 'Motor')} ${p.pos}° · ${p.speed}%`;
    }
    case 'force': return `${L('힘 센서', 'Force')} ${p.value}${p.pressed ? L(' · 눌림', ' · pressed') : ''}`;
    case 'color': return `${L('컬러', 'Color')} ${p.color >= 0 && p.color <= 10 ? L(COLORS_KO[p.color], COLORS_EN[p.color]) : L('없음', 'none')}`;
    case 'distance': return `${L('거리', 'Distance')} ${p.mm < 0 ? '—' : `${(p.mm / 10).toFixed(1)} cm`}`;
    case 'matrix': return L('3×3 라이트', '3×3 light');
  }
}

function hubPanel(no: number, toast: (m: string) => void): HTMLElement {
  const key = `spike.code.${no}`;
  let code = SAMPLE;
  try { code = localStorage.getItem(key) ?? SAMPLE; } catch { /* 저장소 없음 */ }
  const sup = spikeSupport();

  const status = h('div', { class: 'sp-status' }, L('연결 안 됨', 'Not connected'));
  const ports = h('div', { class: 'sp-ports' });
  const imu = h('div', { class: 'sp-imu' });
  const matrix = h('div', { class: 'sp-matrix', 'aria-hidden': 'true' });
  for (let i = 0; i < 25; i++) matrix.append(h('i', {}));
  const out = h('pre', { class: 'sp-console', 'aria-live': 'polite' });
  const ta = h('textarea', { class: 'sp-code', spellcheck: 'false', rows: '14' }) as HTMLTextAreaElement;
  ta.value = code;
  ta.addEventListener('input', () => { try { localStorage.setItem(key, ta.value); } catch { /* 저장소 없음 */ } });
  const slot = h('select', { class: 'sp-slot', title: L('허브의 프로그램 칸', 'Program slot on the hub') }) as HTMLSelectElement;
  for (let i = 0; i < 20; i++) slot.append(h('option', { value: String(i) }, `${L('칸', 'Slot')} ${i}`));

  const log = (s: string) => {
    out.textContent += s;
    out.scrollTop = out.scrollHeight;
  };

  const hub = new SpikeHub({
    onConsole: log,
    onDevices: (st) => drawDevices(st),
    onProgram: (stopped) => {
      log(stopped ? L('■ 프로그램 끝\n', '■ Program ended\n') : L('▶ 프로그램 시작\n', '▶ Program started\n'));
      runBtn.disabled = !hub.connected;
    },
    onClose: () => refresh(),
  });

  function drawDevices(st: DeviceState) {
    put(ports, ...[0, 1, 2, 3, 4, 5].map((i) =>
      h('div', { class: `sp-port${st.ports[i] ? ' on' : ''}` }, h('b', {}, PORTS[i]), h('span', {}, portText(st.ports[i])))));
    const m = st.imu;
    put(imu,
      st.battery !== undefined ? h('span', {}, `🔋 ${st.battery}%`) : null,
      m ? h('span', {}, `${L('회전', 'Yaw')} ${(m.yaw / 10).toFixed(0)}° · ${L('앞뒤', 'Pitch')} ${(m.pitch / 10).toFixed(0)}° · ${L('좌우', 'Roll')} ${(m.roll / 10).toFixed(0)}°`) : null,
    );
    if (st.display) st.display.forEach((v, i) => ((matrix.children[i] as HTMLElement).style.opacity = String(0.12 + (v / 100) * 0.88)));
  }

  const busy = async (btn: HTMLButtonElement, f: () => Promise<void>) => {
    btn.disabled = true;
    try {
      await f();
    } catch (e) {
      const msg = (e as Error).message || String(e);
      // 사용자가 고르기 창을 닫음
      if (!/cancel|No port selected|User cancelled|chooser/i.test(msg)) toast(`${L('허브', 'Hub')} ${no}: ${msg}`);
    }
    refresh();
  };

  const usbBtn = h('button', { type: 'button', class: 'btn btn-sm', disabled: !sup.usb || !sup.secure }, L('🔌 USB 연결', '🔌 Connect USB')) as HTMLButtonElement;
  const bleBtn = h('button', { type: 'button', class: 'btn btn-sm', disabled: !sup.ble || !sup.secure }, L('📶 블루투스 연결', '📶 Connect Bluetooth')) as HTMLButtonElement;
  const offBtn = h('button', { type: 'button', class: 'btn btn-sm btn-ghost' }, L('끊기', 'Disconnect')) as HTMLButtonElement;
  const runBtn = h('button', { type: 'button', class: 'btn btn-sm btn-run' }, L('▶ 올리고 실행', '▶ Upload & run')) as HTMLButtonElement;
  const stopBtn = h('button', { type: 'button', class: 'btn btn-sm' }, L('■ 멈춤', '■ Stop')) as HTMLButtonElement;
  const upBtn = h('button', { type: 'button', class: 'btn btn-sm btn-ghost', title: L('실행하지 않고 칸에만 넣어요', 'Store in the slot without running') }, L('⬆ 올리기만', '⬆ Upload only')) as HTMLButtonElement;
  if (!sup.usb) usbBtn.title = L('이 브라우저는 Web Serial 이 없어요 — 크롬 · 엣지에서 열어 주세요', 'This browser has no Web Serial — use Chrome or Edge');
  if (!sup.ble) bleBtn.title = L('이 브라우저는 Web Bluetooth 가 없어요 — 크롬 · 엣지에서 열어 주세요', 'This browser has no Web Bluetooth — use Chrome or Edge');

  usbBtn.addEventListener('click', () => busy(usbBtn, () => hub.connectUsb()));
  bleBtn.addEventListener('click', () => busy(bleBtn, () => hub.connectBle()));
  offBtn.addEventListener('click', () => busy(offBtn, () => hub.disconnect()));
  const upload = async () => {
    const n = Number(slot.value);
    log(L(`⬆ 칸 ${n} 에 올리는 중…\n`, `⬆ Uploading to slot ${n}…\n`));
    await hub.upload(ta.value, n);
  };
  upBtn.addEventListener('click', () => busy(upBtn, async () => { await upload(); log(L('✓ 올림\n', '✓ Uploaded\n')); }));
  runBtn.addEventListener('click', () => busy(runBtn, async () => { await upload(); await hub.run(Number(slot.value)); }));
  stopBtn.addEventListener('click', () => busy(stopBtn, () => hub.stop(Number(slot.value))));

  function refresh() {
    const c = hub.connected;
    usbBtn.hidden = bleBtn.hidden = c;
    offBtn.hidden = !c;
    runBtn.disabled = stopBtn.disabled = upBtn.disabled = !c;
    if (!c) {
      usbBtn.disabled = !sup.usb || !sup.secure;
      bleBtn.disabled = !sup.ble || !sup.secure;
    }
    status.className = `sp-status${c ? ' on' : ''}`;
    status.textContent = c
      ? `${hub.name || L('이름 없음', 'No name')} · ${hub.via === 'usb' ? 'USB' : L('블루투스', 'Bluetooth')} · ${L('펌웨어', 'firmware')} ${hub.info?.firmware ?? '?'}`
      : L('연결 안 됨', 'Not connected');
    if (!c) drawDevices({ ports: {} });
  }
  refresh();

  return h('section', { class: 'sp-hub' },
    h('header', { class: 'sp-head' }, h('h2', {}, `${L('허브', 'Hub')} ${no}`), status),
    h('div', { class: 'sp-row' }, usbBtn, bleBtn, offBtn),
    h('div', { class: 'sp-live' }, matrix, h('div', { class: 'sp-live-r' }, imu, ports)),
    ta,
    h('div', { class: 'sp-row' }, slot, runBtn, stopBtn, upBtn,
      h('button', { type: 'button', class: 'btn btn-sm btn-ghost', onclick: () => { out.textContent = ''; } }, L('콘솔 지우기', 'Clear console'))),
    out,
  );
}

export function spikeView(o: { toast(m: string): void; onBack(): void }): HTMLElement {
  const sup = spikeSupport();
  return h('section', { class: 'spike' },
    h('div', { class: 'sp-top' },
      h('button', { type: 'button', class: 'btn btn-sm btn-ghost', onclick: o.onBack }, L('← 처음으로', '← Home')),
      h('h1', {}, L('스파이크 프라임 (시험판)', 'SPIKE Prime (preview)')),
    ),
    h('p', { class: 'sp-note' }, L(
      '공식 SPIKE App 3 펌웨어 그대로 써요 — 펌웨어를 바꾸지 않아요. 파이썬은 LEGO 스파이크 앱과 같은 문법(hub · motor · runloop …)으로 허브에서 그대로 돌아요. 허브 두 대를 USB · 블루투스 섞어서 동시에 연결할 수 있어요. 블루투스는 허브의 블루투스 단추를 눌러 깜박일 때 연결하세요. LEGO 스파이크 앱이 같은 허브에 연결돼 있으면 먼저 끊어 주세요.',
      'Uses the official SPIKE App 3 firmware as is — no firmware change. Python uses the same syntax as the LEGO SPIKE app (hub, motor, runloop…) and runs on the hub itself. You can connect two hubs at once, by USB or Bluetooth in any mix. For Bluetooth, press the hub\'s Bluetooth button so it blinks. Disconnect the LEGO SPIKE app from the hub first.',
    )),
    !sup.secure ? h('p', { class: 'sp-warn' }, L('https 주소로 열어야 연결할 수 있어요.', 'Open this page over https to connect.')) : null,
    h('div', { class: 'sp-hubs' }, hubPanel(1, o.toast), hubPanel(2, o.toast)),
    h('p', { class: 'sp-note sp-small' }, L(
      'LEGO, SPIKE 는 LEGO Group 의 상표이며, 이 앱은 LEGO Group 과 관계없어요. 통신은 LEGO 가 공개한 SPIKE Prime 프로토콜 문서를 따라요.',
      'LEGO and SPIKE are trademarks of the LEGO Group, and this app is not affiliated with the LEGO Group. Communication follows LEGO\'s published SPIKE Prime protocol documentation.',
    )),
  );
}
