// 가상 브릭 — EV3 없이 ▶ 실행을 누르면 컴파일한 프로그램을 가상 기계(Vm)로 실제 시간에 맞춰 돌리고,
// 브릭 화면(178 × 128) · 상태 표시등 · 소리 · 모터 A ~ D 를 그린다. 센서 값은 화면에서 바꿔 넣는다.
// 브릭 그림은 우리가 새로 그린 단순한 모양(레고 그림 · 아이콘은 쓰지 않음).
import { Vm, type VmIo } from '../compiler/vm';
import type { Ev3Project } from '../ev3file/project';
import { walkBlocks } from '../ev3file/program';
import { h } from '../ui/dom';
import { L } from '../i18n';
import { rawReflect } from './drive';

export type SensorKind = 'none' | 'touch' | 'color' | 'ultra' | 'gyro' | 'ir' | 'pixy' | 'openmv';
const KIND_KO: Record<SensorKind, string> = {
  none: L('없음', 'None'),
  touch: L('터치', 'Touch'),
  color: L('컬러', 'Color'),
  ultra: L('초음파', 'Ultrasonic'),
  gyro: L('자이로', 'Gyro'),
  ir: L('적외선', 'Infrared'),
  pixy: 'Pixy2',
  openmv: 'OpenMV',
};
/** 카메라가 보는 것 — 위치 · 크기는 화면 비율(0 ~ 1) */
interface Cam {
  /** Pixy2: 0 안 보임 · 1 ~ 7 서명 / OpenMV: 0 안 보임 · 1 색 물체 보임 */
  see: number;
  x: number;
  y: number;
  size: number;
  lamp: boolean;
  /** AprilTag 번호(−1 없음) */
  tag: number;
  line: boolean;
  angle: number;
  offset: number;
}
const SIG_COLORS = ['#9ca3af', '#dc2626', '#16a34a', '#2563eb', '#facc15', '#9333ea', '#f97316', '#0891b2'];
const COLORS = [
  { v: 0, ko: L('없음', 'No color'), c: '#d1d5db' },
  { v: 1, ko: L('검정', 'Black'), c: '#111827' },
  { v: 2, ko: L('파랑', 'Blue'), c: '#2563eb' },
  { v: 3, ko: L('초록', 'Green'), c: '#16a34a' },
  { v: 4, ko: L('노랑', 'Yellow'), c: '#facc15' },
  { v: 5, ko: L('빨강', 'Red'), c: '#dc2626' },
  { v: 6, ko: L('흰색', 'White'), c: '#ffffff' },
  { v: 7, ko: L('갈색', 'Brown'), c: '#92400e' },
];
const W = 178;
const H = 128;

interface Sensor {
  kind: SensorKind;
  /** 터치 눌림 · 반사광 · 거리 · 각도 · 근접 */
  v: number;
  color: number;
  bumps: number;
  /** 적외선 리모컨에서 누르고 있는 버튼(펌웨어 번호) */
  remote?: number;
  cam?: Cam;
}

interface Job {
  kind: 'ms' | 'deg' | 'run';
  left: number;
  /** 각도를 셀 모터 */
  master: number;
  ports: number[];
  brake: boolean;
}
interface Motor {
  large: boolean;
  deg: number;
  /** 지금 도는 속도(%) */
  speed: number;
  /** OUTPUT_SPEED 로 정해 둔 값(시작 전) */
  set: number;
  job: Job | null;
}

/** 프로그램 블록을 보고 포트마다 센서 · 모터 종류 짐작 */
export function guessPorts(proj: Ev3Project): { sensors: SensorKind[]; medium: boolean[] } {
  const sensors: SensorKind[] = ['none', 'none', 'none', 'none'];
  const medium = [false, false, false, false];
  for (const e of proj.programs) {
    if (!e.program) continue;
    for (const b of walkBlocks(e.program.root)) {
      const t = b.target.toLowerCase();
      const port = (b.terms.find((x) => x.id === 'Port' || x.id === 'Ports')?.value ?? '').trim();
      const ps = (/(?:\d+\.)?([A-D1-4+]+)$/i.exec(port)?.[1] ?? '').toUpperCase().split('+');
      let kind: SensorKind | null = null;
      if (/^pixy2/.test(t)) kind = 'pixy';
      else if (/^openmv/.test(t)) kind = 'openmv';
      else if (/touch/.test(t)) kind = 'touch';
      else if (/color/.test(t)) kind = 'color';
      else if (/ultrasonic/.test(t)) kind = 'ultra';
      else if (/gyro/.test(t)) kind = 'gyro';
      else if (/infrared|beacon|remote/.test(t)) kind = 'ir';
      for (const p of ps) {
        if (kind && /^[1-4]$/.test(p) && sensors[+p - 1] === 'none') sensors[+p - 1] = kind;
        if (/medium/.test(t) && /^[A-D]$/.test(p)) medium[p.charCodeAt(0) - 65] = true;
      }
    }
  }
  return { sensors, medium };
}

/** 3D 매트(robot-world)와 잇는 곳 — 모터가 돈 만큼 로봇을 움직이고, 센서 값을 매트에서 읽음 */
export interface WorldLink {
  reset(): void;
  /** dt ms 동안 포트마다 돈 각도(도) */
  step(dt: number, moved: number[]): void;
  /** 매트가 정하는 값 — 없으면 undefined(손으로 넣은 값) */
  sense(port: number, kind: SensorKind, mode: number, k: number): number | undefined;
  /** I2C 센서(Pixy2) 답을 매트에서 — 모르는 명령이면 undefined */
  iic?(port: number, wr: number[], n: number): number[] | undefined;
}
/** 3D 매트를 열어 둔 채로 다시 실행하면 새 가상 브릭에도 바로 열림 */
let worldOpen = false;
let worldScroll = false;
/** 실행 칸의 탭 — 가상 브릭 / 매트(한 번에 하나만 보여서 스크롤하지 않게) */
let vbTab: 'brick' | 'mat' = 'brick';
/** '🤖 매트에서 실행' — 다음 가상 브릭에서 매트를 바로 열고 그 자리로 화면을 옮김 */
export function openWorldNext(mat?: string | null): void {
  worldOpen = true;
  worldScroll = true;
  vbTab = 'mat';
  worldMat = mat ?? null;
}
/** 프로그램이 고른 매트 — 맨 위 주석 '# 매트: rescue' (파이썬) 처럼 */
let worldMat: string | null = null;
let worldRobot: string | null = null;
/** 스파이크처럼 가상 브릭 없이 매트를 여는 곳 — 다음에 열(또는 열려 있는) 매트가 고를 매트 · 로봇 */
export function wantWorld(mat: string | null, robot: string | null): void {
  worldMat = mat;
  worldRobot = robot;
  window.dispatchEvent(new Event('rw-want'));
}
export function takeWorldRobot(): string | null {
  const r = worldRobot;
  worldRobot = null;
  return r;
}
export function takeWorldMat(): string | null {
  const m = worldMat;
  worldMat = null;
  return m;
}
/** 프로그램 글에서 매트 이름 찾기 — '# 매트: rescue' · '# mat: line' */
export function matFromText(t: string): string | null {
  return /^\s*#\s*(?:매트|mat)\s*[:=]\s*([a-z]+)/im.exec(t)?.[1]?.toLowerCase() ?? null;
}
/** 프로그램 글에서 로봇 이름 찾기 — '# 로봇: rescue-large' · '# robot: rescue-large' */
export function robotFromText(t: string): string | null {
  return /^\s*#\s*(?:로봇|robot)\s*[:=]\s*([a-z-]+)/im.exec(t)?.[1]?.toLowerCase() ?? null;
}

export interface VirtualBrickOptions {
  rbf: Uint8Array;
  /** 소리(.rsf) · 그림(.rgf) — 블록에 적힌 이름(확장자 포함) → 내용 */
  files: Map<string, Uint8Array>;
  proj?: Ev3Project;
  /** 프로젝트 없이(파이썬) 돌릴 때 꽂아 둘 센서 */
  sensors?: SensorKind[];
  /** 끝남 · 멈춤 · 오류 */
  onEnd(why: 'done' | 'stop' | 'error', msg?: string): void;
}

export class VirtualBrick {
  el: HTMLElement;
  private vm: Vm;
  private lcd: HTMLCanvasElement;
  private back = document.createElement('canvas');
  private bx: CanvasRenderingContext2D;
  private font = 0;
  private motors: Motor[];
  private sensors: Sensor[];
  private led = 1;
  /** 화면에 쓴 글(지울 때까지) — 매트 심판이 봄(메이즈 D · F) */
  private texts: string[] = [];
  private ledEls: HTMLElement[] = [];
  private motorEls: { needle: SVGElement; deg: HTMLElement; spd: HTMLElement }[] = [];
  private pressed = new Set<number>();
  private bumped = new Set<number>();
  private audio: AudioContext | null = null;
  private soundNode: AudioScheduledSourceNode | null = null;
  private soundUntil = 0;
  private raf = 0;
  private t0 = 0;
  private last = 0;
  private running = false;
  private status: HTMLElement;
  /** 3D 매트 */
  world: WorldLink | null = null;
  private moved = [0, 0, 0, 0];
  private worldBox = h('div', { class: 'vb-world' });
  /** 멈춘 뒤 브릭 화면을 덮는 안내 — 그대로 두면 버튼이 안 먹는 것처럼 보임 */
  private ended = h('div', { class: 'vb-ended', hidden: true },
    h('b', {}, L('프로그램을 멈췄어요', 'Program stopped')),
    h('span', {}, L('다시 하려면 위의 ▶ 실행', 'To run again, click ▶ Run above')));

  constructor(private o: VirtualBrickOptions) {
    this.vm = new Vm(o.rbf);
    const g = o.proj ? guessPorts(o.proj) : { sensors: o.sensors ?? ['none', 'none', 'none', 'none'], medium: [false, false, false, false] };
    this.motors = [0, 1, 2, 3].map((i) => ({ large: !g.medium[i], deg: 0, speed: 0, set: 0, job: null }));
    this.sensors = g.sensors.map((kind) => ({ kind, v: kind === 'color' ? 50 : kind === 'ultra' ? 30 : 0, color: 0, bumps: 0 }));
    this.back.width = W;
    this.back.height = H;
    this.bx = this.back.getContext('2d')!;
    this.clearAll();
    this.lcd = h('canvas', { class: 'vb-lcd', width: String(W), height: String(H) });
    this.status = h('p', { class: 'vb-status' }, L('준비', 'Ready'));
    this.el = this.build();
    this.worldButton();
    this.flush();
    const self = this;
    const io: VmIo = {
      hw: (n, a) => self.hw(n, a),
      busy: (n, a) => self.busy(n, a),
      count: (p) => self.motors[p & 3]?.deg ?? 0,
      speed: (p) => self.motors[p & 3]?.speed ?? 0,
      button: (id, bump) => {
        const any = id === 7;
        if (bump) {
          const hit = any ? self.bumped.size > 0 : self.bumped.has(id);
          if (any) self.bumped.clear();
          else self.bumped.delete(id);
          return hit;
        }
        return any ? self.pressed.size > 0 : self.pressed.has(id);
      },
      bumps: (p) => self.sensors[p & 3]?.bumps ?? 0,
      type: (p) => (p >= 16 ? (self.motors[(p - 16) & 3].large ? 7 : 8) : 0),
    };
    this.vm.io = io;
    this.vm.sensor = (port, mode) => this.sensorValue(port, mode);
    this.vm.iic = (port, wr, n) => this.iicValue(port, wr, n);
    this.vm.random = (lo, hi) => lo + Math.floor(Math.random() * (hi - lo + 1));
  }

  // ── 실행 ─────────────────────────────

  /** 한 번 돈 프로그램을 처음부터 다시 — 새 Vm 에 같은 연결 */
  private ran = false;
  start(): void {
    if (this.ran) {
      const old = this.vm;
      this.vm = new Vm(this.o.rbf);
      this.vm.io = old.io;
      this.vm.sensor = old.sensor;
      this.vm.iic = old.iic;
      this.vm.random = old.random;
      for (const m of this.motors) {
        m.deg = 0;
        m.speed = 0;
        m.set = 0;
        m.job = null;
      }
      this.clearAll();
      this.texts = [];
      this.flush();
    }
    this.ran = true;
    try {
      this.audio = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
    } catch {
      this.audio = null;
    }
    this.running = true;
    this.ended.hidden = true;
    this.t0 = performance.now();
    this.last = 0;
    this.moved = [0, 0, 0, 0];
    this.world?.reset();
    this.say(L('실행 중', 'Running'));
    const tick = () => {
      if (!this.running) return;
      try {
        this.frame();
      } catch (err) {
        this.finish('error', (err as Error).message);
        return;
      }
      if (this.running) this.raf = window.setTimeout(tick, 16);
    };
    this.raf = window.setTimeout(tick, 16);
  }

  stop(): void {
    if (this.running) this.finish('stop');
  }

  get isRunning(): boolean {
    return this.running;
  }

  private frame() {
    const vm = this.vm;
    let el = performance.now() - this.t0;
    // 창이 숨겨졌다 돌아오면 밀린 시간을 건너뜀
    if (el - this.last > 250) {
      this.t0 += el - this.last - 16;
      el = this.last + 16;
    }
    // 개발 때만 — 빨리 감기(window.__turbo = 한 번에 갈 ms)로 샘플 시험
    const turbo = import.meta.env.DEV ? (window as unknown as { __turbo?: number }).__turbo : 0;
    if (turbo) el = this.last + turbo;
    while (this.last < el) {
      const target = Math.min(el, this.last + 5);
      vm.run(2500, target, true); // 5ms 에 2,500 걸음 — 실제 브릭 빠르기쯤
      if (vm.now < target) vm.now = target;
      this.motorStep(target - this.last);
      if (this.world) {
        this.world.step(target - this.last, this.moved);
        this.moved = [0, 0, 0, 0];
      }
      this.last = target;
      if (vm.stopped || (vm.threads.length && vm.threads.every((t) => t.done))) {
        this.finish('done');
        return;
      }
    }
    if (vm.hw.length > 2000) vm.hw.length = 0;
    this.drawMotors();
  }

  private finish(why: 'done' | 'stop' | 'error', msg?: string) {
    this.running = false;
    clearTimeout(this.raf);
    for (const m of this.motors) {
      m.speed = 0;
      m.job = null;
    }
    this.stopSound();
    this.drawMotors();
    this.audio?.close().catch(() => undefined);
    this.audio = null;
    this.led = 1;
    this.drawLed();
    if (why === 'stop') this.ended.hidden = false;
    this.say(why === 'done'
        ? L('프로그램이 끝났어요', 'Program finished')
        : why === 'stop'
          ? L('멈췄어요', 'Stopped')
          : L('오류로 멈췄어요: ', 'Stopped with an error: ') + (msg ?? ''));
    this.o.onEnd(why, msg);
  }

  private say(t: string) {
    this.status.textContent = t;
  }

  // ── 장치 명령 ─────────────────────────────

  private ports(nos: number): number[] {
    return [0, 1, 2, 3].filter((i) => nos & (1 << i));
  }

  private hw(n: string, a: (number | string)[]) {
    const N = (i: number) => Number(a[i]) || 0;
    switch (n) {
      // 화면
      case 'UI_DRAW.UPDATE':
        return this.flush();
      case 'UI_DRAW.CLEAN':
        this.texts = [];
        return this.clearAll();
      case 'UI_DRAW.FILLWINDOW': {
        const y0 = N(1), y1 = N(2);
        this.bx.fillStyle = N(0) ? '#000' : '#fff';
        this.bx.fillRect(0, y0, W, y1 ? y1 : H - y0);
        if (y0 === 0 && (!y1 || y1 >= H)) this.texts = [];
        return;
      }
      case 'UI_DRAW.SCROLL': {
        const y = N(0);
        const part = this.bx.getImageData(0, y, W, H - y);
        this.clearAll();
        this.bx.putImageData(part, 0, 0);
        return;
      }
      case 'UI_DRAW.SELECT_FONT':
        this.font = N(0);
        return;
      case 'UI_DRAW.TEXT': {
        const big = this.font === 2;
        this.bx.font = `${big ? 'bold 16px' : this.font === 1 ? 'bold 9px' : '10px'} monospace`;
        this.bx.textBaseline = 'top';
        this.bx.fillStyle = N(0) ? '#000' : '#fff';
        this.bx.fillText(String(a[3] ?? ''), N(1), N(2));
        this.texts.push(String(a[3] ?? ''));
        if (this.texts.length > 30) this.texts.shift();
        return;
      }
      case 'UI_DRAW.PIXEL':
        this.bx.fillStyle = N(0) ? '#000' : '#fff';
        this.bx.fillRect(N(1), N(2), 1, 1);
        return;
      case 'UI_DRAW.LINE':
        this.bx.strokeStyle = N(0) ? '#000' : '#fff';
        this.bx.lineWidth = 1;
        this.bx.beginPath();
        this.bx.moveTo(N(1) + 0.5, N(2) + 0.5);
        this.bx.lineTo(N(3) + 0.5, N(4) + 0.5);
        this.bx.stroke();
        return;
      case 'UI_DRAW.RECT':
      case 'UI_DRAW.FILLRECT':
        if (n === 'UI_DRAW.FILLRECT') {
          this.bx.fillStyle = N(0) ? '#000' : '#fff';
          this.bx.fillRect(N(1), N(2), N(3), N(4));
        } else {
          this.bx.strokeStyle = N(0) ? '#000' : '#fff';
          this.bx.strokeRect(N(1) + 0.5, N(2) + 0.5, Math.max(0, N(3) - 1), Math.max(0, N(4) - 1));
        }
        return;
      case 'UI_DRAW.CIRCLE':
      case 'UI_DRAW.FILLCIRCLE':
        this.bx.beginPath();
        this.bx.arc(N(1) + 0.5, N(2) + 0.5, N(3), 0, Math.PI * 2);
        if (n === 'UI_DRAW.FILLCIRCLE') {
          this.bx.fillStyle = N(0) ? '#000' : '#fff';
          this.bx.fill();
        } else {
          this.bx.strokeStyle = N(0) ? '#000' : '#fff';
          this.bx.stroke();
        }
        return;
      case 'UI_DRAW.BMPFILE':
        return this.bmp(N(0), N(1), N(2), String(a[3] ?? ''));
      // 표시등
      case 'UI_WRITE.LED':
        this.led = N(0);
        return this.drawLed();
      // 소리
      case 'SOUND.TONE':
        return this.tone(N(0), N(1), N(2));
      case 'SOUND.PLAY':
      case 'SOUND.REPEAT':
        return this.playFile(N(0), String(a[1] ?? ''), n === 'SOUND.REPEAT');
      case 'SOUND.BREAK':
        return this.stopSound();
      // 모터
      case 'OUTPUT_SPEED':
      case 'OUTPUT_POWER':
        for (const p of this.ports(N(1))) {
          const m = this.motors[p];
          m.set = N(2);
          if (m.job) m.speed = N(2);
        }
        return;
      case 'OUTPUT_START':
        for (const p of this.ports(N(1))) {
          const m = this.motors[p];
          m.speed = m.set;
          m.job = { kind: 'run', left: 0, master: p, ports: [p], brake: false };
        }
        return;
      case 'OUTPUT_STOP':
        for (const p of this.ports(N(1))) {
          this.motors[p].speed = 0;
          this.motors[p].job = null;
        }
        return;
      case 'OUTPUT_CLR_COUNT':
      case 'OUTPUT_RESET':
        for (const p of this.ports(N(1))) this.motors[p].deg = 0;
        return;
      case 'OUTPUT_TIME_SPEED':
      case 'OUTPUT_STEP_SPEED': {
        const ps = this.ports(N(1));
        const amt = N(3) + N(4) + N(5);
        for (const p of ps) {
          const m = this.motors[p];
          m.speed = N(2);
          m.job = { kind: amt ? (n === 'OUTPUT_TIME_SPEED' ? 'ms' : 'deg') : 'run', left: Math.abs(amt), master: p, ports: [p], brake: !!N(6) };
        }
        return;
      }
      case 'OUTPUT_STEP_SYNC':
      case 'OUTPUT_TIME_SYNC': {
        const ps = this.ports(N(1));
        if (!ps.length) return;
        const sp = N(2);
        const turn = Math.max(-200, Math.min(200, N(3)));
        const amt = N(4);
        const a0 = turn < 0 ? (sp * (100 + turn)) / 100 : sp;
        const a1 = turn > 0 ? (sp * (100 - turn)) / 100 : sp;
        const master = Math.abs(a0) >= Math.abs(a1) ? ps[0] : ps[ps.length - 1];
        const job: Job = { kind: amt ? (n === 'OUTPUT_TIME_SYNC' ? 'ms' : 'deg') : 'run', left: Math.abs(amt), master, ports: ps, brake: !!N(5) };
        ps.forEach((p, i) => {
          this.motors[p].speed = i === 0 ? a0 : a1;
          this.motors[p].job = job;
        });
        return;
      }
    }
  }

  private busy(n: string, a: (number | string)[]): boolean {
    if (n === 'SOUND_READY') return this.vm.now < this.soundUntil;
    return this.ports(Number(a[1]) || 0).some((p) => {
      const j = this.motors[p].job;
      return !!j && j.kind !== 'run';
    });
  }

  /** 모터 돌리기 — dt ms */
  private motorStep(dt: number) {
    const rate = (m: Motor) => (m.large ? 0.0105 : 0.0156) * m.speed; // 도 / ms
    const jobs = new Set<Job>();
    for (const m of this.motors) if (m.job) jobs.add(m.job);
    for (const j of jobs) {
      let f = 1;
      if (j.kind === 'ms') {
        f = Math.min(1, j.left / dt);
        j.left -= dt;
      } else if (j.kind === 'deg') {
        const md = Math.abs(rate(this.motors[j.master]) * dt);
        f = md > 0 ? Math.min(1, j.left / md) : 1;
        j.left -= md;
        if (md === 0) j.left = 0;
      }
      for (const p of j.ports) {
        const d = rate(this.motors[p]) * dt * f;
        this.motors[p].deg += d;
        this.moved[p] += d;
      }
      if (j.kind !== 'run' && j.left <= 0) {
        for (const p of j.ports) {
          this.motors[p].speed = 0;
          this.motors[p].job = null;
        }
      }
    }
  }

  // ── 센서 ─────────────────────────────

  private sensorValue(port: number, mode0: number): number {
    const k = Math.floor(mode0 / 100);
    const mode = mode0 % 100;
    if (port >= 16) {
      const m = this.motors[(port - 16) & 3];
      return mode === 1 ? m.deg / 360 : mode === 2 ? m.speed : m.deg;
    }
    const s = this.sensors[port & 3];
    if (!s) return 0;
    if (this.world && s.kind !== 'none') {
      const w = this.world.sense(port & 3, s.kind, mode, k);
      if (w !== undefined) return w;
    }
    switch (s.kind) {
      case 'touch':
        return mode === 1 ? s.bumps : s.v ? 1 : 0;
      case 'color':
        if (mode === 2) return s.color;
        if (mode === 4) {
          const c = COLORS[s.color]?.c ?? '#000000';
          return parseInt(c.slice(1 + k * 2, 3 + k * 2), 16) || 0;
        }
        return mode === 3 ? rawReflect(s.v) : s.v;
      case 'ultra':
        return mode === 1 ? Math.round((s.v / 2.54) * 10) / 10 : mode === 2 ? (s.v < 255 ? 1 : 0) : s.v;
      case 'gyro':
        return mode === 1 || (mode === 3 && k === 1) ? 0 : s.v;
      case 'ir':
        return mode === 1 ? (k === 0 ? 0 : s.v) : mode === 2 ? (k === 0 ? (s.remote ?? 0) : 0) : s.v;
      case 'openmv': {
        // 우리 OpenMV 프로그램 — QVGA 320 × 240
        const c = this.camOf(s);
        const x = Math.round(c.x * 319);
        const y = Math.round(c.y * 239);
        const w = Math.round(c.size * 320);
        const v = mode === 0 ? (c.see ? [1, x, y, w, w] : [0, 0, 0, 0, 0]) : mode === 1 ? (c.line ? [1, c.angle, c.offset] : [0, 0, 0]) : mode === 2 ? (c.tag >= 0 ? [c.tag, x, y, 0] : [-1, 0, 0, 0]) : [];
        return v[k] ?? 0;
      }
    }
    return 0;
  }

  private camOf(s: Sensor): Cam {
    return (s.cam ??= { see: 0, x: 0.5, y: 0.5, size: 0.2, lamp: false, tag: -1, line: false, angle: 0, offset: 0 });
  }
  /** Pixy2(레고판) I2C 응답 — 펌웨어 lego_getData() 의 꼴 */
  private iicValue(port: number, wr: number[], n: number): number[] {
    const s = this.sensors[port & 3];
    if (s?.kind !== 'pixy') return [];
    const fromWorld = this.world?.iic?.(port & 3, wr, n);
    if (fromWorld) return fromWorld;
    const c = this.camOf(s);
    const cmd = wr[1];
    const box = [Math.round(c.x * 255), Math.round(c.y * 255), Math.round(c.size * 255), Math.round(c.size * 255)];
    const zero = new Array(n).fill(0);
    if (cmd === 0x50) return c.see ? [c.see, 0, ...box] : zero;
    if (cmd > 0x50 && cmd < 0x58) return c.see === cmd - 0x50 ? [1, ...box] : zero;
    if (cmd === 0x62) {
      c.lamp = !!wr[2];
      this.redrawSensors?.();
      return [1];
    }
    if (cmd === 0x58) return zero;
    // 0x5a 선 추적 — 매트가 없으면 선 없음 / 0x5e 색 — 매트가 없으면 검정
    if (cmd === 0x5a) return [255, 255, 255, 0];
    if (cmd === 0x5e) return [0, 0, 0];
    return [1];
  }
  private redrawSensors?: () => void;
  /** Pixy2 칸 그림들 — 매트가 그린 카메라 화면을 받음(null 이면 손 조작 화면으로) */
  private pixyCams = new Set<(src: HTMLCanvasElement | null) => void>();
  private pixyLive = false;
  pixyFrame(src: HTMLCanvasElement | null): void {
    if (!src && !this.pixyLive) return;
    this.pixyLive = !!src;
    for (const f of [...this.pixyCams]) f(src);
  }
  /** OpenMV 칸들 — 매트(레스큐 메이즈)에서 그 포트 카메라가 보는 그림(null 이면 손 조작으로) */
  private omvCams = new Set<{ s: Sensor; f: (src: HTMLCanvasElement | null) => void }>();
  private omvLive = new Set<number>();
  omvFrame(port: number, src: HTMLCanvasElement | null): void {
    if (!src && !this.omvLive.has(port)) return;
    if (src) this.omvLive.add(port);
    else this.omvLive.delete(port);
    for (const c of [...this.omvCams]) if (this.sensors.indexOf(c.s) === port) c.f(src);
  }

  // ── 화면 ─────────────────────────────

  private clearAll() {
    this.bx.fillStyle = '#fff';
    this.bx.fillRect(0, 0, W, H);
  }

  private flush() {
    const c = this.lcd.getContext('2d')!;
    c.drawImage(this.back, 0, 0);
  }

  private find(name: string, ext: string): Uint8Array | undefined {
    const want = (name.replace(/^.*\//, '') + ext).toLowerCase();
    for (const [k, v] of this.o.files) if (k.replace(/^.*\//, '').toLowerCase() === want || k.toLowerCase() === (name + ext).toLowerCase()) return v;
    return undefined;
  }

  /** .rgf — 너비 · 높이 바이트, 줄마다 왼쪽부터 아래 비트 = 검정 */
  private bmp(color: number, x: number, y: number, name: string) {
    const b = this.find(name, '.rgf');
    if (!b || b.length < 2) return;
    const w = b[0], hh = b[1];
    const row = Math.ceil(w / 8);
    this.bx.fillStyle = color ? '#000' : '#fff';
    for (let r = 0; r < hh; r++)
      for (let c = 0; c < w; c++) {
        const byte = b[2 + r * row + (c >> 3)];
        if (byte !== undefined && byte & (1 << (c & 7))) this.bx.fillRect(x + c, y + r, 1, 1);
      }
  }

  // ── 소리 ─────────────────────────────

  private stopSound() {
    try {
      this.soundNode?.stop();
    } catch {
      /* 이미 멈춤 */
    }
    this.soundNode = null;
    this.soundUntil = 0;
  }

  private gain(vol: number): GainNode | null {
    if (!this.audio) return null;
    this.audio.resume().catch(() => undefined);
    const g = this.audio.createGain();
    g.gain.value = Math.max(0, Math.min(100, vol)) / 100 * 0.25;
    g.connect(this.audio.destination);
    return g;
  }

  private tone(vol: number, freq: number, ms: number) {
    this.stopSound();
    this.soundUntil = ms ? this.vm.now + ms : Infinity;
    const g = this.gain(vol);
    if (!g || !this.audio) return;
    const o = this.audio.createOscillator();
    o.type = 'square';
    o.frequency.value = Math.max(20, freq);
    o.connect(g);
    o.start();
    if (ms) o.stop(this.audio.currentTime + ms / 1000);
    this.soundNode = o;
  }

  /** .rsf — 머리 8바이트(크기 · 표본 빠르기), 부호 없는 8비트 */
  private playFile(vol: number, name: string, loop: boolean) {
    this.stopSound();
    const b = this.find(name, '.rsf');
    if (!b || b.length < 9) return;
    const rate = ((b[4] << 8) | b[5]) || 8000;
    const n = b.length - 8;
    this.soundUntil = loop ? Infinity : this.vm.now + (n / rate) * 1000;
    const g = this.gain(vol);
    if (!g || !this.audio) return;
    const buf = this.audio.createBuffer(1, n, Math.max(3000, Math.min(96000, rate)));
    const ch = buf.getChannelData(0);
    for (let i = 0; i < n; i++) ch[i] = (b[8 + i] - 128) / 128;
    const s = this.audio.createBufferSource();
    s.buffer = buf;
    s.loop = loop;
    s.connect(g);
    s.start();
    this.soundNode = s;
  }

  // ── 그리기 ─────────────────────────────

  private drawLed() {
    const p = this.led;
    const col = p === 0 ? '' : [2, 5, 8].includes(p) ? 'red' : [3, 6, 9].includes(p) ? 'orange' : 'green';
    const blink = p >= 4 && p <= 6 ? 'blink' : p >= 7 ? 'pulse' : '';
    for (const e of this.ledEls) e.className = 'vb-led' + (col ? ' ' + col : '') + (blink ? ' ' + blink : '');
  }

  private drawMotors() {
    this.motors.forEach((m, i) => {
      const e = this.motorEls[i];
      if (!e) return;
      e.needle.setAttribute('transform', `rotate(${m.deg % 360} 20 20)`);
      e.deg.textContent = `${Math.round(m.deg)}°`;
      e.spd.textContent = m.speed ? `${Math.round(m.speed)}%` : '';
    });
  }

  private build(): HTMLElement {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = (tag: string, at: Record<string, string>) => {
      const e = document.createElementNS(ns, tag);
      for (const [k, v] of Object.entries(at)) e.setAttribute(k, v);
      return e;
    };
    const motorRow = h('div', { class: 'vb-motors' });
    ['A', 'B', 'C', 'D'].forEach((port, i) => {
      const s = svg('svg', { viewBox: '0 0 40 40', class: 'vb-dial' });
      s.append(svg('circle', { cx: '20', cy: '20', r: '17', class: 'vb-dial-ring' }));
      const needle = svg('line', { x1: '20', y1: '20', x2: '20', y2: '5', class: 'vb-needle' });
      s.append(needle, svg('circle', { cx: '20', cy: '20', r: '3', class: 'vb-hub' }));
      const deg = h('span', { class: 'vb-deg' }, '0°');
      const spd = h('span', { class: 'vb-spd' });
      const typ = h('button', { type: 'button', class: 'vb-mtype', title: L('큰 모터 / 중간 모터 바꾸기', 'Switch large / medium motor') }, this.motors[i].large ? L('큰', 'L') : L('중간', 'M'));
      typ.addEventListener('click', () => {
        this.motors[i].large = !this.motors[i].large;
        typ.textContent = this.motors[i].large ? L('큰', 'L') : L('중간', 'M');
      });
      this.motorEls.push({ needle, deg, spd });
      motorRow.append(h('div', { class: 'vb-motor' }, h('b', {}, port), s as unknown as HTMLElement, deg, spd, typ));
    });

    const btn = (id: number, cls: string, label: string) => {
      const b = h('button', { type: 'button', class: 'vb-btn ' + cls, 'aria-label': label, title: label });
      const down = (e: Event) => {
        e.preventDefault();
        if (id === 6) {
          this.stop();
          this.ended.hidden = false; // 이미 끝난 프로그램의 화면도 닫음(실제 브릭처럼)
          return;
        }
        this.pressed.add(id);
      };
      const up = () => {
        if (this.pressed.delete(id)) this.bumped.add(id);
      };
      b.addEventListener('pointerdown', down);
      b.addEventListener('pointerup', up);
      b.addEventListener('pointerleave', up);
      return b;
    };
    const ledL = h('span', { class: 'vb-led green' });
    const ledR = h('span', { class: 'vb-led green' });
    this.ledEls = [ledL, ledR];
    const pad = h('div', { class: 'vb-pad' },
      btn(6, 'back', L('뒤로(프로그램 멈춤)', 'Back (stops the program)')),
      h('div', { class: 'vb-cross' },
        btn(1, 'up', L('위', 'Up')),
        btn(5, 'left', L('왼쪽', 'Left')),
        btn(2, 'center', L('가운데', 'Center')),
        btn(4, 'right', L('오른쪽', 'Right')),
        btn(3, 'down', L('아래', 'Down')),
      ),
    );
    const body = h('div', { class: 'vb-body' }, h('div', { class: 'vb-screen' }, this.lcd, this.ended), h('div', { class: 'vb-leds' }, ledL, pad, ledR));

    const sensorRows = h('div', { class: 'vb-sensors' });
    const drawSensors = () => {
      sensorRows.textContent = '';
      this.sensors.forEach((s, i) => sensorRows.append(this.sensorRow(s, i, drawSensors)));
    };
    this.redrawSensors = drawSensors;
    drawSensors();

    const brickPane = h('div', { class: 'vb-pane' },
      body,
      motorRow,
      h('h3', { class: 'vb-h' }, L('센서 (값을 바꿔 보세요)', 'Sensors (try changing the values)')),
      sensorRows,
    );
    const tabBtn = (t: 'brick' | 'mat', label: string) => {
      const b = h('button', { type: 'button', class: 'vb-tab', role: 'tab' }, label);
      b.addEventListener('click', () => this.setTab(t));
      return b;
    };
    this.tabs = {
      brick: tabBtn('brick', L('🧱 가상 브릭', '🧱 Virtual brick')),
      mat: tabBtn('mat', L('🤖 매트', '🤖 Mat')),
      brickPane,
    };
    const root = h('div', { class: 'vbrick' },
      h('div', { class: 'vb-tabs', role: 'tablist' }, this.tabs.brick, this.tabs.mat),
      this.status,
      brickPane,
      this.worldBox,
    );
    this.setTab(vbTab);
    return root;
  }

  /** 포트마다 꽂은 센서 종류 */
  /** 화면에 쓴 글(지우기 전까지) */
  screenText(): string {
    return this.texts.join(' ');
  }
  /** 불빛 색 — '' 꺼짐 · 'green' · 'red' · 'orange' */
  ledColor(): string {
    const p = this.led;
    return p === 0 ? '' : [2, 5, 8].includes(p) ? 'red' : [3, 6, 9].includes(p) ? 'orange' : 'green';
  }
  sensorKinds(): SensorKind[] {
    return this.sensors.map((s) => s.kind);
  }

  private tabs: { brick: HTMLElement; mat: HTMLElement; brickPane: HTMLElement } | null = null;
  /** 탭 바꾸기 — 가상 브릭 · 매트 중 하나만 보임 */
  setTab(t: 'brick' | 'mat'): void {
    vbTab = t;
    if (!this.tabs) return;
    this.tabs.brickPane.hidden = t !== 'brick';
    this.worldBox.hidden = t !== 'mat';
    // 매트를 볼 때는 상태 줄을 숨김 — 위 실행 막대에 같은 말이 있음
    this.status.hidden = t === 'mat';
    for (const k of ['brick', 'mat'] as const) {
      this.tabs[k].classList.toggle('on', k === t);
      this.tabs[k].setAttribute('aria-selected', String(k === t));
    }
  }

  /** '🤖 3D 로봇 · 매트' — 누를 때 three.js 를 받아 옴 */
  private worldButton() {
    const b = h('button', { type: 'button', class: 'btn' }, L('🤖 3D 로봇 · 매트 열기', '🤖 Open the 3D robot and mat'));
    const open = async (show = false) => {
      b.disabled = true;
      b.textContent = L('3D 화면을 준비하는 중…', 'Getting the 3D view ready…');
      try {
        const m = await import('./robot-world');
        this.worldBox.textContent = '';
        m.mountWorld(this.worldBox, this, () => {
          window.dispatchEvent(new Event('rw-close'));
          worldOpen = false;
          this.world = null;
          this.worldBox.textContent = '';
          this.worldButton();
          this.setTab('brick');
        });
        worldOpen = true;
        window.dispatchEvent(new Event('rw-open'));
        if (show || worldScroll) this.setTab('mat');
        if (worldScroll) {
          worldScroll = false;
          const top = this.tabs?.brick.parentElement;
          requestAnimationFrame(() => top?.scrollIntoView({ block: 'start', behavior: 'smooth' }));
        }
      } catch (err) {
        b.disabled = false;
        b.textContent = L('🤖 3D 로봇 · 매트 열기', '🤖 Open the 3D robot and mat');
        this.say(L('3D 화면을 열지 못했어요: ', 'Could not open the 3D view: ') + (err as Error).message);
      }
    };
    b.addEventListener('click', () => void open(true));
    this.worldBox.append(b, h('span', { class: 'muted' }, L(' BrickLink Studio 모형(.io)을 넣어 매트 위에서 움직여 봐요', ' Load a BrickLink Studio model (.io) and drive it on a mat')));
    if (worldOpen) void open();
  }

  /** 카메라 — 작은 화면에서 물체를 끌어 옮기고 무엇이 보이는지 고름 */
  private camCtl(s: Sensor, redraw: () => void): HTMLElement {
    const c = this.camOf(s);
    const pixy = s.kind === 'pixy';
    const cv = h('canvas', { class: 'vb-cam', width: '160', height: '120', title: L('물체를 끌어 옮겨 보세요', 'Drag the object around') });
    const draw = () => {
      const g = cv.getContext('2d')!;
      g.fillStyle = '#1f2937';
      g.fillRect(0, 0, 160, 120);
      if (c.line && !pixy) {
        const a = (c.angle * Math.PI) / 180;
        const mx = 80 + (c.offset / 160) * 80;
        g.strokeStyle = '#f9fafb';
        g.lineWidth = 4;
        g.beginPath();
        g.moveTo(mx - Math.sin(a) * 70, 60 + Math.cos(a) * 70);
        g.lineTo(mx + Math.sin(a) * 70, 60 - Math.cos(a) * 70);
        g.stroke();
      }
      const r = c.size * 80;
      if (c.see) {
        g.fillStyle = pixy ? SIG_COLORS[c.see] : '#dc2626';
        g.fillRect(c.x * 160 - r, c.y * 120 - r, r * 2, r * 2);
      }
      if (!pixy && c.tag >= 0) {
        g.fillStyle = '#fff';
        g.fillRect(c.x * 160 - 12, c.y * 120 - 12, 24, 24);
        g.fillStyle = '#000';
        g.font = 'bold 13px sans-serif';
        g.textAlign = 'center';
        g.fillText(String(c.tag), c.x * 160, c.y * 120 + 5);
      }
      if (pixy && c.lamp) {
        g.fillStyle = '#fde68a';
        g.beginPath();
        g.arc(152, 8, 5, 0, 7);
        g.fill();
      }
    };
    const move = (e: PointerEvent) => {
      const b = cv.getBoundingClientRect();
      c.x = Math.max(0, Math.min(1, (e.clientX - b.left) / b.width));
      c.y = Math.max(0, Math.min(1, (e.clientY - b.top) / b.height));
      draw();
    };
    cv.addEventListener('pointerdown', (e) => {
      if (pixy && this.pixyLive) return;
      cv.setPointerCapture(e.pointerId);
      move(e);
    });
    cv.addEventListener('pointermove', (e) => {
      if (cv.hasPointerCapture(e.pointerId)) move(e);
    });
    const pick = (label: string, opts: [number, string][], now: number, set: (v: number) => void) => {
      const el = h('select', { class: 'vb-kind', 'aria-label': label });
      for (const [v, t] of opts) {
        const o = h('option', { value: String(v) }, t);
        if (v === now) o.selected = true;
        el.append(o);
      }
      el.addEventListener('change', () => {
        set(Number(el.value));
        draw();
      });
      return el;
    };
    const range = (label: string, min: number, max: number, now: number, set: (v: number) => void) => {
      const r = h('input', { type: 'range', min: String(min), max: String(max), value: String(now), class: 'vb-range', 'aria-label': label, title: label });
      r.addEventListener('input', () => {
        set(Number(r.value));
        draw();
      });
      return r;
    };
    const size = range(L('물체 크기', 'Object size'), 2, 60, Math.round(c.size * 100), (v) => (c.size = v / 100));
    const parts: HTMLElement[] = [];
    if (pixy) {
      parts.push(pick(L('보이는 서명', 'Signature seen'), [[0, L('안 보임', 'Nothing')], ...[1, 2, 3, 4, 5, 6, 7].map((n): [number, string] => [n, L(`서명 ${n}`, `Signature ${n}`)])], c.see, (v) => (c.see = v)), size);
      parts.push(h('span', { class: 'vb-val muted' }, c.lamp ? L('조명 켜짐', 'Lamp on') : ''));
    } else {
      parts.push(pick(L('색 물체', 'Color blob'), [[0, L('색 물체 없음', 'No blob')], [1, L('색 물체 보임', 'Blob seen')]], c.see, (v) => (c.see = v)), size);
      parts.push(pick('AprilTag', [[-1, L('태그 없음', 'No tag')], ...Array.from({ length: 10 }, (_, n): [number, string] => [n, L(`태그 ${n}`, `Tag ${n}`)])], c.tag, (v) => (c.tag = v)));
      const ln = h('input', { type: 'checkbox' }) as HTMLInputElement;
      ln.checked = c.line;
      ln.addEventListener('change', () => {
        c.line = ln.checked;
        draw();
      });
      parts.push(h('label', { class: 'vb-val' }, ln, L(' 선', ' Line')), range(L('선 각도', 'Line angle'), -90, 90, c.angle, (v) => (c.angle = v)), range(L('선 위치', 'Line offset'), -160, 160, c.offset, (v) => (c.offset = v)));
    }
    parts.push(h('a', { class: 'vb-val', href: import.meta.env.BASE_URL + 'cameras/' + (L('', 'en') ? '?lang=en' : ''), target: '_blank', rel: 'noopener' }, L('연결 안내', 'Setup guide')));
    draw();
    void redraw;
    const ctlRow = h('span', { class: 'vb-ctl' }, ...parts);
    const live = h('span', { class: 'vb-val muted' }, pixy ? L('매트의 Pixy2 카메라 화면이에요 — 프로그램이 이 값을 받아요', 'The Pixy2 camera on the mat — the program reads these values') : L('매트의 OpenMV 카메라 화면이에요 — 프로그램이 이 값을 받아요', 'The OpenMV camera on the mat — the program reads these values'));
    live.hidden = true;
    if (!pixy) {
      const o = {
        s,
        f: (src: HTMLCanvasElement | null) => {
          if (!cv.isConnected) {
            this.omvCams.delete(o);
            return;
          }
          ctlRow.hidden = !!src;
          live.hidden = !src;
          if (!src) return draw();
          cv.getContext('2d')!.drawImage(src, 0, 0, cv.width, cv.height);
        },
      };
      this.omvCams.add(o);
      if (this.omvLive.has(this.sensors.indexOf(s))) {
        ctlRow.hidden = true;
        live.hidden = false;
      }
    }
    if (pixy) {
      const f = (src: HTMLCanvasElement | null) => {
        // 센서 줄을 다시 그리면 예전 칸은 버림
        if (!cv.isConnected) {
          this.pixyCams.delete(f);
          return;
        }
        ctlRow.hidden = !!src;
        live.hidden = !src;
        cv.title = src ? L('Pixy2 카메라가 보는 것(매트)', 'What the Pixy2 camera sees (mat)') : L('물체를 끌어 옮겨 보세요', 'Drag the object around');
        if (!src) return draw();
        const g = cv.getContext('2d')!;
        g.drawImage(src, 0, 0, cv.width, cv.height);
      };
      this.pixyCams.add(f);
      if (this.pixyLive) {
        ctlRow.hidden = true;
        live.hidden = false;
      }
    }
    return h('span', { class: 'vb-ctl col' }, cv, live, ctlRow);
  }

  private sensorRow(s: Sensor, i: number, redraw: () => void): HTMLElement {
    const sel = h('select', { class: 'vb-kind', 'aria-label': L(`포트 ${i + 1} 센서`, `Port ${i + 1} sensor`) });
    for (const k of Object.keys(KIND_KO) as SensorKind[]) {
      const o = h('option', { value: k }, KIND_KO[k]);
      if (k === s.kind) o.selected = true;
      sel.append(o);
    }
    sel.addEventListener('change', () => {
      s.kind = sel.value as SensorKind;
      s.v = s.kind === 'color' ? 50 : s.kind === 'ultra' ? 30 : 0;
      redraw();
    });
    let ctl: HTMLElement | null = null;
    const slider = (min: number, max: number, unit: string) => {
      const out = h('span', { class: 'vb-val' }, `${s.v}${unit}`);
      const r = h('input', { type: 'range', min: String(min), max: String(max), value: String(s.v), class: 'vb-range' });
      r.addEventListener('input', () => {
        s.v = Number(r.value);
        out.textContent = `${s.v}${unit}`;
      });
      return h('span', { class: 'vb-ctl' }, r, out);
    };
    if (s.kind === 'touch') {
      const b = h('button', { type: 'button', class: 'vb-touch' }, L('누르기', 'Press'));
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        s.v = 1;
        b.classList.add('on');
      });
      const up = () => {
        if (!s.v) return;
        s.v = 0;
        s.bumps++;
        b.classList.remove('on');
      };
      b.addEventListener('pointerup', up);
      b.addEventListener('pointerleave', up);
      ctl = h('span', { class: 'vb-ctl' }, b, h('span', { class: 'vb-val muted' }, L('누르는 동안 눌림', 'Pressed while held')));
    } else if (s.kind === 'color') {
      const sw = h('span', { class: 'vb-swatches' });
      for (const c of COLORS) {
        const b = h('button', { type: 'button', class: 'vb-sw' + (c.v === s.color ? ' on' : ''), title: c.ko, style: `background:${c.c}` });
        b.addEventListener('click', () => {
          s.color = c.v;
          for (const x of sw.children) x.classList.remove('on');
          b.classList.add('on');
        });
        sw.append(b);
      }
      ctl = h('span', { class: 'vb-ctl col' }, slider(0, 100, L('% 빛', '% light')), sw);
    } else if (s.kind === 'ultra') ctl = slider(0, 255, 'cm');
    else if (s.kind === 'gyro') ctl = slider(-180, 180, '°');
    else if (s.kind === 'ir') {
      const keys = h('select', { class: 'vb-kind', 'aria-label': L('리모컨 버튼(채널 1)', 'Remote button (channel 1)') });
      [L('리모컨: 안 누름', 'Remote: none'), L('왼쪽 위', 'Left up'), L('왼쪽 아래', 'Left down'), L('오른쪽 위', 'Right up'), L('오른쪽 아래', 'Right down'), L('둘 다 위', 'Both up'), L('왼쪽 위 + 오른쪽 아래', 'Left up + right down'), L('왼쪽 아래 + 오른쪽 위', 'Left down + right up'), L('둘 다 아래', 'Both down'), L('비컨', 'Beacon')].forEach((t, i) => {
        const o = h('option', { value: String(i) }, t);
        if (i === (s.remote ?? 0)) o.selected = true;
        keys.append(o);
      });
      keys.addEventListener('change', () => (s.remote = Number(keys.value)));
      ctl = h('span', { class: 'vb-ctl col' }, slider(0, 100, ''), keys);
    }
    else if (s.kind === 'pixy' || s.kind === 'openmv') ctl = this.camCtl(s, redraw);
    return h('div', { class: 'vb-sensor' }, h('b', {}, String(i + 1)), sel, ctl);
  }
}
