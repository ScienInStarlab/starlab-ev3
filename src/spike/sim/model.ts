// 가상 허브의 하드웨어 모형 — 모터 · 센서 · 화면 · 단추 · 기울기.
// 모터 위치는 '언제부터 어떤 속도로' 로 적어 두고 그때그때 시간으로 셈(타이머 없이도 맞음).
// 파이썬(spike_sim.py)이 _hw 로 부르고, 화면에는 실제 허브와 같은 DeviceState 로 보냄.
import type { DeviceState, PortState } from '../protocol';

export type PortKind = 'none' | 'motorL' | 'motorM' | 'motorS' | 'color' | 'distance' | 'force';
export const PORT_KINDS: PortKind[] = ['none', 'motorM', 'motorL', 'motorS', 'color', 'distance', 'force'];

/** 장치 번호 — device.id() 와 DeviceState 의 모터 type */
const DEV_ID: Record<PortKind, number> = { none: 0, motorM: 0x30, motorL: 0x31, motorS: 0x41, color: 61, distance: 62, force: 63 };
/** 모터 가장 빠른 속도 (°/s) */
const MAX: Partial<Record<PortKind, number>> = { motorM: 1110, motorL: 1050, motorS: 660 };

interface Motor {
  /** 시작 위치(상대) · 그때 시각 · 속도(°/s, 부호 = 방향) · 멈출 시각 */
  p0: number;
  t0: number;
  v: number;
  end: number;
  /** 절대 위치 = 상대 + base */
  base: number;
  duty: number;
}

export interface SensorIn {
  color: number; // −1 ~ 10
  refl: number; // 0 ~ 100
  mm: number; // −1 = 못 잼
  force: number; // 0 ~ 100
  /** 실제 바닥 빛(빨강 · 초록 · 파랑, 0 ~ 1024) — 시뮬레이터 바닥에서 읽을 때만, 없으면 색 번호로 */
  rgb?: [number, number, number];
}

/** 색 번호 → 대략의 반사광 · RGB (화면에서 색만 골랐을 때) */
const REFL = [5, 30, 25, 20, 45, 50, 35, 80, 60, 40, 100];
const RGB: [number, number, number][] = [
  [30, 30, 30], [700, 100, 600], [400, 100, 700], [80, 150, 700], [300, 600, 900], [100, 700, 600],
  [100, 700, 150], [900, 850, 100], [950, 500, 80], [900, 100, 80], [1000, 1000, 1000],
];

export class SimHub {
  kinds: PortKind[] = ['none', 'none', 'none', 'none', 'none', 'none'];
  motors: Motor[] = [];
  sensors: SensorIn[] = [];
  display: number[] = new Array(25).fill(0);
  light: [number, number] = [-1, -1];
  /** 단추를 누른 시각 (안 누름 null) */
  buttons: Record<number, number | null> = { 1: null, 2: null };
  tiltIn: [number, number, number] = [0, 0, 0];
  yawZero = 0;
  gestureQ = -1;
  taps = 0;
  /** 자동으로 장치를 붙였을 때 (화면이 고르기 칸을 고치게) */
  onKinds?: () => void;
  /** 바퀴 굴린 양을 밖(매트)에 알림 */
  constructor(public now: () => number = () => performance.now()) {
    for (let i = 0; i < 6; i++) {
      this.motors.push({ p0: 0, t0: 0, v: 0, end: 0, base: 0, duty: 0 });
      this.sensors.push({ color: -1, refl: 0, mm: -1, force: 0 });
    }
  }

  setKind(p: number, k: PortKind): void {
    if (this.kinds[p] === k) return;
    this.kinds[p] = k;
    this.motors[p] = { p0: 0, t0: this.now(), v: 0, end: 0, base: 0, duty: 0 };
  }
  /** 파이썬이 빈 포트를 쓰면 그 장치를 붙여 줌 (가상 허브라 너그럽게) */
  private ensure(p: number, want: 'motor' | 'color' | 'distance' | 'force'): void {
    const k = this.kinds[p];
    if (want === 'motor' ? k.startsWith('motor') : k === want) return;
    this.setKind(p, want === 'motor' ? 'motorM' : want);
    this.onKinds?.();
  }
  reset(): void {
    for (let p = 0; p < 6; p++) this.motors[p] = { p0: 0, t0: this.now(), v: 0, end: 0, base: this.motors[p].base + this.pos(p), duty: 0 };
    this.display.fill(0);
    this.light = [-1, -1];
    this.gestureQ = -1;
    this.taps = 0;
  }

  // ---- 모터 ----
  pos(p: number, t = this.now()): number {
    const m = this.motors[p];
    return m.p0 + (m.v * (Math.min(t, m.end) - m.t0)) / 1000;
  }
  vel(p: number, t = this.now()): number {
    const m = this.motors[p];
    return t < m.end ? m.v : 0;
  }
  private max(p: number): number {
    return MAX[this.kinds[p]] ?? 1110;
  }
  private clamp(p: number, v: number): number {
    const mx = this.max(p);
    return Math.max(-mx, Math.min(mx, v));
  }
  private go(p: number, v: number, end: number): void {
    const t = this.now();
    const m = this.motors[p];
    m.p0 = this.pos(p, t);
    m.t0 = t;
    m.v = v;
    m.end = end;
    m.duty = Math.round((v / this.max(p)) * 10000);
  }
  mensure(p: number): void {
    this.ensure(p, 'motor');
  }
  mrun(p: number, vel: number): void {
    this.ensure(p, 'motor');
    this.go(p, this.clamp(p, vel), Infinity);
  }
  mdeg(p: number, deg: number, vel: number): void {
    this.ensure(p, 'motor');
    const v = Math.abs(this.clamp(p, vel)) * Math.sign(deg || 0) * (vel < 0 ? -1 : 1);
    if (!v || !deg) return this.go(p, 0, this.now());
    this.go(p, v, this.now() + (Math.abs(deg) / Math.abs(v)) * 1000);
  }
  mtime(p: number, ms: number, vel: number): void {
    this.ensure(p, 'motor');
    this.go(p, this.clamp(p, vel), this.now() + Math.max(0, ms));
  }
  /** 절대 위치로 — direction: 0 시계 · 1 반시계 · 2 가까운 쪽 · 3 먼 쪽 */
  mabs(p: number, target: number, vel: number, dir: number): void {
    this.ensure(p, 'motor');
    const cur = this.abs(p);
    let d = (((target - cur) % 360) + 540) % 360 - 180; // −180 ~ 179
    if (dir === 0 && d < 0) d += 360;
    if (dir === 1 && d > 0) d -= 360;
    if (dir === 3) d = d > 0 ? d - 360 : d + 360;
    this.mdeg(p, d, Math.abs(vel));
  }
  mrel(p: number, target: number, vel: number): void {
    this.ensure(p, 'motor');
    this.mdeg(p, target - this.pos(p), Math.abs(vel));
  }
  mstop(p: number): void {
    this.go(p, 0, this.now());
  }
  mdone(p: number): boolean {
    return this.now() >= this.motors[p].end;
  }
  abs(p: number): number {
    const a = Math.round(this.motors[p].base + this.pos(p));
    return ((a % 360) + 540) % 360 - 180;
  }
  mget(p: number, what: string): number {
    this.ensure(p, 'motor');
    if (what === 'abs') return this.abs(p);
    if (what === 'rel') return Math.round(this.pos(p));
    if (what === 'vel') return Math.round(this.vel(p));
    return this.now() < this.motors[p].end ? this.motors[p].duty : 0;
  }
  mset_rel(p: number, pos: number): void {
    const t = this.now();
    const m = this.motors[p];
    const cur = this.pos(p, t);
    m.base += cur - pos;
    m.p0 = pos;
    m.t0 = t;
    if (m.end < t) m.end = t;
  }
  mduty(p: number, pwm: number): void {
    this.ensure(p, 'motor');
    this.go(p, (Math.max(-10000, Math.min(10000, pwm)) / 10000) * this.max(p), Infinity);
  }
  all_stop(): void {
    for (let p = 0; p < 6; p++) this.mstop(p);
  }

  // ---- 센서 ----
  scolor(p: number): number {
    this.ensure(p, 'color');
    return this.sensors[p].color;
  }
  srefl(p: number): number {
    this.ensure(p, 'color');
    return this.sensors[p].refl;
  }
  srgbi(p: number): string {
    this.ensure(p, 'color');
    const c = this.sensors[p].color;
    const [r, g, b] = this.sensors[p].rgb ?? (c >= 0 && c <= 10 ? RGB[c] : [0, 0, 0]);
    return `${r},${g},${b},${Math.round((this.sensors[p].refl / 100) * 1024)}`;
  }
  sdist(p: number): number {
    this.ensure(p, 'distance');
    return this.sensors[p].mm;
  }
  sforce(p: number): number {
    this.ensure(p, 'force');
    return this.sensors[p].force;
  }
  dev_id(p: number): number {
    return DEV_ID[this.kinds[p]];
  }
  /** 화면에서 센서 값을 바꿈 — 색만 바꾸면 반사광도 그 색에 맞춤 */
  setSensor(p: number, s: Partial<SensorIn>): void {
    const cur = this.sensors[p];
    if (s.color !== undefined && s.refl === undefined && s.color !== cur.color) cur.refl = s.color >= 0 ? REFL[s.color] : 0;
    // 화면에서 색만 고르면 바닥 RGB 는 버리고 색 번호로
    if (s.color !== undefined && s.rgb === undefined) cur.rgb = undefined;
    Object.assign(cur, s);
  }

  // ---- 허브 ----
  matrix(csv: string): void {
    const v = csv.split(',').map(Number);
    for (let i = 0; i < 25; i++) this.display[i] = v[i] || 0;
  }
  button(b: number): number {
    const t = this.buttons[b];
    return t === null || t === undefined ? 0 : Math.max(1, Math.round(this.now() - t));
  }
  press(b: number, down: boolean): void {
    this.buttons[b] = down ? this.now() : null;
  }
  tilt(): string {
    const [y, p, r] = this.tiltIn;
    let yaw = Math.round(y - this.yawZero);
    yaw = ((yaw % 360) + 540) % 360 - 180;
    return `${yaw * 10},${Math.round(p * 10)},${Math.round(r * 10)}`;
  }
  reset_yaw(a: number): void {
    this.yawZero = this.tiltIn[0] - a / 10;
  }
  up_face(): number {
    const [, p, r] = this.tiltIn;
    if (Math.abs(p) < 45 && Math.abs(r) < 45) return 0; // TOP
    if (Math.abs(p) >= Math.abs(r)) return p > 0 ? 1 : 4; // FRONT · BACK
    return r > 0 ? 2 : 5; // RIGHT · LEFT
  }
  gesture(): number {
    const g = this.gestureQ;
    this.gestureQ = -1;
    return g;
  }
  doGesture(g: number): void {
    this.gestureQ = g;
    if (g === 0) this.taps++;
    if (g === 1) this.taps += 2;
  }
  tap_count(): number {
    return this.taps;
  }
  reset_tap_count(): void {
    this.taps = 0;
  }

  /** 화면에 보낼 상태 — 실제 허브의 DeviceNotification 과 같은 꼴 */
  state(): DeviceState {
    const t = this.now();
    const ports: Record<number, PortState> = {};
    for (let p = 0; p < 6; p++) {
      const k = this.kinds[p];
      const s = this.sensors[p];
      if (k.startsWith('motor')) ports[p] = { kind: 'motor', type: DEV_ID[k], abs: this.abs(p), power: 0, speed: Math.round((this.vel(p, t) / this.max(p)) * 100), pos: Math.round(this.pos(p, t)) };
      else if (k === 'color') ports[p] = { kind: 'color', color: s.color, r: 0, g: 0, b: 0 };
      else if (k === 'distance') ports[p] = { kind: 'distance', mm: s.mm };
      else if (k === 'force') ports[p] = { kind: 'force', value: s.force, pressed: s.force > 0 };
    }
    const [y, p, r] = this.tilt().split(',').map(Number);
    return { ports, display: this.display.slice(), imu: { up: this.up_face(), yawFace: 0, yaw: y, pitch: p, roll: r, acc: [0, 0, 1000], gyro: [0, 0, 0] } };
  }
}

/** 코드를 보고 포트에 무엇이 꽂혔는지 짐작 — motor.run(port.A …) 이면 A 는 모터 */
export function guessPorts(code: string): PortKind[] {
  const k: PortKind[] = ['none', 'none', 'none', 'none', 'none', 'none'];
  const set = (letter: string, kind: PortKind) => {
    const i = 'ABCDEF'.indexOf(letter);
    if (i >= 0 && k[i] === 'none') k[i] = kind;
  };
  for (const m of code.matchAll(/\b(motor|color_sensor|distance_sensor|force_sensor)\.\w+\(\s*port\.([A-F])/g))
    set(m[2], m[1] === 'motor' ? 'motorM' : m[1] === 'color_sensor' ? 'color' : m[1] === 'distance_sensor' ? 'distance' : 'force');
  for (const m of code.matchAll(/motor_pair\.pair\([^,]+,\s*port\.([A-F])\s*,\s*port\.([A-F])/g)) {
    set(m[1], 'motorM');
    set(m[2], 'motorM');
  }
  return k;
}
