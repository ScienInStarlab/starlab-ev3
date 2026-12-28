// 가상 허브 (화면 쪽) — 일꾼을 만들고 · 실행 · 멈춤 · 센서 값 · 소리.
import type { DeviceState } from '../protocol';
import type { FromWorker, ToWorker } from './worker';
import type { PortKind, SensorIn } from './model';

export interface VirtualEvents {
  onConsole(text: string): void;
  onDevices(st: DeviceState, light: [number, number], kinds: PortKind[]): void;
  onProgram(stopped: boolean): void;
  /** 파이썬을 받는 중(true) · 다 받음(false) */
  onLoading(on: boolean): void;
}

export class VirtualHub {
  /** 같은 화면의 가상 허브들 — 허브끼리 통신(cobricks)을 서로 전해 줌 */
  private static all = new Set<VirtualHub>();
  private w: Worker | null = null;
  running = false;
  kinds: PortKind[] = ['none', 'none', 'none', 'none', 'none', 'none'];
  private stopTimer = 0;
  private ac: AudioContext | null = null;
  private osc: OscillatorNode | null = null;
  constructor(private ev: VirtualEvents) {
    VirtualHub.all.add(this);
  }

  private worker(): Worker {
    if (this.w) return this.w;
    const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (e: MessageEvent<FromWorker>) => this.on(e.data);
    w.onerror = (e) => this.ev.onConsole(`⚠ ${e.message}\n`);
    this.w = w;
    this.send({ t: 'kinds', kinds: this.kinds });
    return w;
  }
  private send(m: ToWorker) {
    this.w?.postMessage(m);
  }
  private on(m: FromWorker) {
    switch (m.t) {
      case 'loading':
        this.ev.onLoading(m.what !== 'done');
        break;
      case 'out':
        this.ev.onConsole(m.text);
        break;
      case 'err':
        this.ev.onConsole('⚠ ' + m.text);
        break;
      case 'started':
        this.running = true;
        this.ev.onProgram(false);
        break;
      case 'ended':
        clearTimeout(this.stopTimer);
        this.running = false;
        this.hush();
        this.ev.onProgram(true);
        break;
      case 'dev':
        this.kinds = m.kinds;
        this.ev.onDevices(m.st, m.light, m.kinds);
        break;
      case 'beep':
        this.beep(m.freq, m.ms, m.vol);
        break;
      case 'hush':
        this.hush();
        break;
      case 'comm': {
        let n = 0;
        for (const o of VirtualHub.all) if (o !== this && o.running) { o.send({ t: 'comm', text: m.text }); n++; }
        this.send({ t: 'commack', id: m.id, n });
        if (!n) this.ev.onConsole('⚠ 받을 가상 허브가 없어요 — ＋ 허브 추가로 허브를 하나 더 넣고, 그쪽 프로그램을 먼저 실행해 두세요.\n');
        break;
      }
    }
  }

  /** 실행 — 처음이면 파이썬(약 10MB)을 받는 시간이 걸림 */
  run(code: string): void {
    this.audio();
    this.worker();
    this.send({ t: 'run', code });
  }
  /** 멈춤 — 파이썬이 await 없이 도는 중이면 일꾼을 끝내고 새로 (다음 실행 때 다시 만듦) */
  stop(): void {
    if (!this.w || !this.running) return;
    this.send({ t: 'stop' });
    clearTimeout(this.stopTimer);
    this.stopTimer = window.setTimeout(() => {
      if (!this.running) return;
      this.w?.terminate();
      this.w = null;
      this.running = false;
      this.hush();
      this.ev.onConsole('■\n');
      this.ev.onProgram(true);
    }, 600);
  }
  setKinds(k: PortKind[]): void {
    this.kinds = k.slice();
    this.send({ t: 'kinds', kinds: this.kinds });
  }
  /** 실행 전에도 화면이 돌게 (센서 값 · 고르기를 보여 줌) */
  wake(): void {
    this.worker();
  }
  sensor(p: number, s: Partial<SensorIn>): void {
    this.send({ t: 'sensor', p, s });
  }
  button(b: number, down: boolean): void {
    this.send({ t: 'button', b, down });
  }
  tilt(v: [number, number, number]): void {
    this.send({ t: 'tilt', v });
  }
  gesture(g: number): void {
    this.send({ t: 'gesture', g });
  }
  dispose(): void {
    VirtualHub.all.delete(this);
    this.w?.terminate();
    this.w = null;
    this.hush();
  }

  // ---- 소리 ----
  private audio(): AudioContext | null {
    try {
      if (!this.ac) this.ac = new AudioContext();
      if (this.ac.state === 'suspended') void this.ac.resume();
    } catch {
      this.ac = null;
    }
    return this.ac;
  }
  private beep(freq: number, ms: number, vol: number) {
    const ac = this.audio();
    if (!ac) return;
    this.hush();
    const o = ac.createOscillator();
    const g = ac.createGain();
    o.type = 'square';
    o.frequency.value = freq;
    g.gain.value = Math.max(0, Math.min(1, vol / 100)) * 0.15;
    o.connect(g).connect(ac.destination);
    o.start();
    o.stop(ac.currentTime + ms / 1000);
    this.osc = o;
  }
  private hush() {
    try {
      this.osc?.stop();
    } catch {
      /* 이미 멈춤 */
    }
    this.osc = null;
  }
}
