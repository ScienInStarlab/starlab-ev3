// 스파이크 가상 허브 → 매트(EV3 와 같은 3D 로봇 · 매트 화면).
// 허브의 모터가 돈 만큼 매트의 로봇을 움직이고, 매트에서 읽은 센서 값을 허브에 돌려줌.
import type { DeviceState } from '../protocol';
import type { SensorKind, WorldLink } from '../../sim/virtual-brick';
import type { WorldHost } from '../../sim/robot-world';
import type { PortKind } from './model';
import type { VirtualHub } from './vhub';

/** EV3 색 번호(0 없음 · 1 검정 · 2 파랑 · 3 초록 · 4 노랑 · 5 빨강 · 6 흰색 · 7 갈색) → 스파이크 */
const EV3_TO_SPIKE = [-1, 0, 3, 6, 7, 9, 10, 8];

export class SpikeWorldHost implements WorldHost {
  world: WorldLink | null = null;
  motorPorts = 6;
  mirrorLeft = true;
  hostKey = 'spike';
  defaultWheels: [number, number] = [0, 1];
  private last: number[] | null = null;
  private lastT = 0;
  constructor(private vh: VirtualHub, private run: () => void) {}

  get isRunning(): boolean {
    return this.vh.running;
  }
  start(): void {
    this.run();
  }
  stop(): void {
    this.vh.stop();
  }
  sensorKinds(): SensorKind[] {
    return this.vh.kinds.map((k: PortKind): SensorKind => (k === 'color' ? 'color' : k === 'distance' ? 'ultra' : k === 'force' ? 'touch' : 'none'));
  }
  pixyFrame(): void {}
  omvFrame(): void {}
  screenText(): string {
    return '';
  }
  ledColor(): string {
    return '';
  }

  /** 프로그램 시작 — 매트도 처음부터 */
  started(): void {
    this.world?.reset();
    this.last = null;
  }

  /** 허브 상태가 올 때마다 — 로봇을 움직이고 센서 값을 돌려줌 */
  tick(st: DeviceState): void {
    const w = this.world;
    if (!w) return;
    const now = performance.now();
    const pos = [0, 1, 2, 3, 4, 5].map((p) => {
      const s = st.ports[p];
      return s?.kind === 'motor' ? s.pos : 0;
    });
    if (this.last) {
      const moved = pos.map((v, i) => v - this.last![i]);
      const dt = Math.min(200, now - this.lastT);
      if (moved.some((m) => m !== 0) || this.vh.running) w.step(dt, moved);
    }
    this.last = pos;
    this.lastT = now;
    this.vh.kinds.forEach((k, p) => {
      if (k === 'color') {
        const c = w.sense(p, 'color', 2, 0);
        const refl = w.sense(p, 'color', 0, 0);
        // 바닥의 실제 빛(0 ~ 255)을 스파이크 rgbi() 범위(0 ~ 1024)로
        const rgb = [0, 1, 2].map((k) => Math.round(((w.sense(p, 'color', 4, k) ?? 0) / 255) * 1024)) as [number, number, number];
        if (c !== undefined || refl !== undefined) this.vh.sensor(p, { color: c !== undefined ? EV3_TO_SPIKE[c] ?? -1 : -1, refl: refl ?? 0, rgb });
      } else if (k === 'distance') {
        const cm = w.sense(p, 'ultra', 0, 0);
        if (cm !== undefined) this.vh.sensor(p, { mm: cm >= 200 ? -1 : Math.round(cm * 10) });
      } else if (k === 'force') {
        const t = w.sense(p, 'touch', 0, 0);
        if (t !== undefined) this.vh.sensor(p, { force: t ? 100 : 0 });
      }
    });
    // 자이로 — 스파이크 요는 시계 방향이 − (EV3 자이로와 반대)
    const g = w.sense(0, 'gyro', 0, 0);
    if (g !== undefined) this.vh.tilt([-g, 0, 0]);
  }
}
