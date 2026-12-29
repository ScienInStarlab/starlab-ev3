/// <reference lib="webworker" />
// 가상 허브 일꾼 — 브라우저 안 파이썬(Pyodide)에서 스파이크 파이썬을 돌림.
// 화면이 멈추지 않게 따로 된 일꾼에서 돌고, 멈춤은 작업 취소 → 안 되면 화면이 일꾼을 끝냄.
import SIM from './spike_sim.py?raw';
import { SimHub, type PortKind, type SensorIn } from './model';

const PYODIDE = 'https://cdn.jsdelivr.net/pyodide/v0.28.3/full/pyodide.mjs';

export type ToWorker =
  | { t: 'run'; code: string }
  | { t: 'stop' }
  | { t: 'kinds'; kinds: PortKind[] }
  | { t: 'sensor'; p: number; s: Partial<SensorIn> }
  | { t: 'button'; b: number; down: boolean }
  | { t: 'tilt'; v: [number, number, number] }
  | { t: 'gesture'; g: number }
  | { t: 'wheels' }
  | { t: 'comm'; text: string }
  | { t: 'commack'; id: number; n: number };
export type FromWorker =
  | { t: 'ready' }
  | { t: 'loading'; what: string }
  | { t: 'out'; text: string }
  | { t: 'err'; text: string }
  | { t: 'started' }
  | { t: 'ended' }
  | { t: 'dev'; st: ReturnType<SimHub['state']>; light: [number, number]; kinds: PortKind[] }
  | { t: 'beep'; freq: number; ms: number; vol: number }
  | { t: 'hush' }
  | { t: 'comm'; text: string; id: number };

const post = (m: FromWorker) => (self as unknown as DedicatedWorkerGlobalScope).postMessage(m);
const hub = new SimHub();
const inbox: string[] = [];
const acks = new Map<number, number>();
let ackId = 0;

// 파이썬이 부르는 것 (_hw)
const hw = {
  matrix: (csv: string) => hub.matrix(csv),
  light: (which: number, c: number) => (hub.light[which ? 1 : 0] = c),
  button: (b: number) => hub.button(b),
  beep: (freq: number, ms: number, vol: number) => post({ t: 'beep', freq, ms, vol }),
  sound_stop: () => post({ t: 'hush' }),
  tilt: () => hub.tilt(),
  reset_yaw: (a: number) => hub.reset_yaw(a),
  up_face: () => hub.up_face(),
  gesture: () => hub.gesture(),
  tap_count: () => hub.tap_count(),
  reset_tap_count: () => hub.reset_tap_count(),
  mensure: (p: number) => hub.mensure(p),
  mrun: (p: number, v: number) => hub.mrun(p, v),
  mdeg: (p: number, d: number, v: number) => hub.mdeg(p, d, v),
  mtime: (p: number, ms: number, v: number) => hub.mtime(p, ms, v),
  mabs: (p: number, pos: number, v: number, dir: number) => hub.mabs(p, pos, v, dir),
  mrel: (p: number, pos: number, v: number) => hub.mrel(p, pos, v),
  mstop: (p: number) => hub.mstop(p),
  mdone: (p: number) => hub.mdone(p),
  mget: (p: number, w: string) => hub.mget(p, w),
  mset_rel: (p: number, pos: number) => hub.mset_rel(p, pos),
  mduty: (p: number, pwm: number) => hub.mduty(p, pwm),
  all_stop: () => hub.all_stop(),
  scolor: (p: number) => hub.scolor(p),
  srefl: (p: number) => hub.srefl(p),
  srgbi: (p: number) => hub.srgbi(p),
  sdist: (p: number) => hub.sdist(p),
  sforce: (p: number) => hub.sforce(p),
  dev_id: (p: number) => hub.dev_id(p),
  // 허브끼리 통신 (같은 화면의 다른 가상 허브로)
  csend: (text: string) => {
    const id = ++ackId;
    post({ t: 'comm', text: String(text), id });
    return id;
  },
  /** 보낸 것을 받은 허브 수 (아직 모르면 -1) */
  cack: (id: number) => {
    const n = acks.get(id);
    if (n === undefined) return -1;
    acks.delete(id);
    return n;
  },
  // null 은 파이썬에서 jsnull 이 되므로 undefined(→ None)
  crecv: () => (inbox.length ? inbox.shift()! : undefined),
};

interface Py {
  runPythonAsync(code: string, o?: { globals?: unknown }): Promise<unknown>;
  runPython(code: string, o?: { globals?: unknown }): unknown;
  registerJsModule(name: string, mod: object): void;
  setStdout(o: { batched: (s: string) => void }): void;
  setStderr(o: { batched: (s: string) => void }): void;
  globals: { get(n: string): (() => unknown) };
}
let py: Py | null = null;
let loading: Promise<Py> | null = null;
let running = false;

async function boot(): Promise<Py> {
  if (py) return py;
  if (!loading)
    loading = (async () => {
      post({ t: 'loading', what: 'python' });
      const m = (await import(/* @vite-ignore */ PYODIDE)) as { loadPyodide(o?: object): Promise<Py> };
      const p = await m.loadPyodide();
      p.registerJsModule('_hw', hw);
      p.setStdout({ batched: (s) => post({ t: 'out', text: s + '\n' }) });
      // 오류는 짧게 한 줄로 따로 보냄(shortErr) — 파이썬의 긴 추적 글은 감춤
      p.setStderr({ batched: () => undefined });
      py = p;
      return p;
    })();
  return loading;
}

/** 파이썬 오류 → 짧게 (줄 번호 · 마지막 줄) */
function shortErr(e: unknown): string {
  const msg = String((e as Error)?.message ?? e);
  const lines = msg.trim().split('\n');
  const at = [...lines].reverse().find((l) => /File "<exec>", line \d+/.test(l));
  const line = at ? at.replace(/.*line (\d+).*/, '$1') : '';
  const last = lines[lines.length - 1];
  return (line ? `line ${line}: ` : '') + last;
}

let tick = 0;
function startTick() {
  if (tick) return;
  tick = self.setInterval(() => {
    post({ t: 'dev', st: hub.state(), light: hub.light, kinds: hub.kinds });
    // 16 ms(화면 한 장) 마다 — 매트 위 로봇이 이 간격으로 움직이고 센서 값을 받으므로, 길면 센서가 늦어져 빨리 달릴 때 선을 놓침(예전 40 ms)
  }, 16) as unknown as number;
}

async function run(code: string) {
  const p = await boot();
  hub.reset();
  inbox.length = 0;
  acks.clear();
  // 모듈을 새로 — 지난 실행의 화면 · 작업 · 짝을 지움
  p.runPython(SIM);
  const g = (p.globals.get('dict') as () => unknown)();
  running = true;
  post({ t: 'started' });
  try {
    await p.runPythonAsync(code, { globals: g });
    // runloop.run(…) 으로 건 작업이 다 끝날 때까지 (_wait_all 은 spike_sim.py 의 것)
    await p.runPythonAsync('await _wait_all()');
  } catch (e) {
    const s = shortErr(e);
    if (!/SystemExit|_Stop|CancelledError/.test(s)) post({ t: 'err', text: s + '\n' });
  } finally {
    running = false;
    hub.all_stop();
    post({ t: 'ended' });
  }
}

self.onmessage = (e: MessageEvent<ToWorker>) => {
  const m = e.data;
  switch (m.t) {
    case 'comm':
      if (running) inbox.push(m.text);
      break;
    case 'commack':
      acks.set(m.id, m.n);
      break;
    case 'run':
      startTick();
      if (!running) void run(m.code);
      break;
    case 'stop':
      if (py && running) {
        try {
          py.runPython('_cancel_all()');
        } catch {
          /* 이미 끝남 */
        }
      }
      break;
    case 'kinds':
      m.kinds.forEach((k, i) => hub.setKind(i, k));
      startTick();
      break;
    case 'sensor':
      hub.setSensor(m.p, m.s);
      break;
    case 'button':
      hub.press(m.b, m.down);
      break;
    case 'tilt':
      hub.tiltIn = m.v;
      break;
    case 'gesture':
      hub.doGesture(m.g);
      break;
  }
};
post({ t: 'ready' });
// 미리 받아 둠 — 첫 실행이 빨라지게
void boot().then(() => post({ t: 'loading', what: 'done' })).catch((err) => post({ t: 'err', text: 'Python: ' + String(err?.message ?? err) + '\n' }));
