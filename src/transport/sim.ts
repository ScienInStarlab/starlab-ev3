// 가상 브릭 — 실제 EV3 없이 화면 · 시험용 (주소 끝 ?sim=brick)
// 우리가 보내는 다이렉트 · 시스템 명령만 알아듣고, 펌웨어처럼 응답 메시지를 만듦
import { op, sub } from '../protocol/bytecode';
import { SYS, T } from '../protocol/packet';
import { counterOf, type Transport } from './types';
import { L } from '../i18n';

interface SimMotor {
  type: number;
  deg: number;
  speed: number;
  on: boolean;
}

export interface SimState {
  name: string;
  sensors: { type: number; mode: number; value: (mode: number, t: number) => number }[];
  motors: SimMotor[];
  files: Map<string, number>;
  /** 보낸 파일 내용 */
  blobs?: Map<string, Uint8Array>;
  /** 실행 중인 프로그램 경로 */
  running?: string | null;
}

export function defaultSim(): SimState {
  return {
    name: 'EV3',
    sensors: [
      { type: 16, mode: 0, value: (_m, t) => (Math.sin(t / 900) > 0.6 ? 1 : 0) },
      { type: 32, mode: 0, value: (m, t) => (m === 1 ? Math.round(Math.cos(t / 700) * 40) : Math.round(Math.sin(t / 1400) * 90)) },
      { type: 29, mode: 0, value: (m, t) => (m === 2 ? Math.floor(t / 1500) % 8 : Math.round(45 + Math.sin(t / 500) * 35)) },
      { type: 30, mode: 0, value: (m, t) => Math.round((m === 1 ? 4 : 10) * (12 + Math.sin(t / 800) * 8) * 10) / 10 },
    ],
    motors: [
      { type: 8, deg: 0, speed: 0, on: false },
      { type: 7, deg: 0, speed: 0, on: false },
      { type: 7, deg: 0, speed: 0, on: false },
      { type: 126, deg: 0, speed: 0, on: false },
    ],
    files: new Map([
      ['../prjs/BrkProg_SAVE/Demo.rpf', 512],
      ['../prjs/gyro/Program.rbf', 1840],
      ['../prjs/gyro/m01.rbf', 920],
      ['../prjs/charging/Program.rbf', 2210],
    ]),
  };
}

type Par = { k: 'c'; v: number } | { k: 'g'; i: number } | { k: 's'; s: string };

/** 바이트코드 인자 하나 읽기 (bytecodes.h PRIMPAR) */
export function readPar(b: Uint8Array, at: number): [Par, number] {
  const x = b[at];
  if (!(x & 0x80)) {
    if (x & 0x40) return [{ k: (x & 0x20) ? 'g' : 'c', i: x & 0x1f, v: 0 } as Par, at + 1];
    const v = x & 0x20 ? (x & 0x3f) - 64 : x & 0x3f;
    return [{ k: 'c', v }, at + 1];
  }
  if (x === 0x84) {
    let e = at + 1;
    while (b[e] !== 0) e++;
    return [{ k: 's', s: new TextDecoder().decode(b.subarray(at + 1, e)) }, e + 1];
  }
  const n = [0, 1, 2, 4][x & 0x07];
  let v = 0;
  for (let j = 0; j < n; j++) v |= b[at + 1 + j] << (8 * j);
  if (n === 1) v = (v << 24) >> 24;
  if (n === 2) v = (v << 16) >> 16;
  if (x & 0x40) return [{ k: x & 0x20 ? 'g' : 'c', i: v, v: 0 } as Par, at + 1 + n];
  return [{ k: 'c', v }, at + 1 + n];
}

export function simTransport(state: SimState = defaultSim(), latencyMs = 15): Transport {
  let closed = false;
  let last = Date.now();
  let handles = 0;
  const dl = new Map<number, { path: string; size: number; parts: number[] }>();
  const tick = () => {
    const now = Date.now();
    for (const m of state.motors) if (m.on) m.deg += (m.speed * 10 * (now - last)) / 1000;
    last = now;
  };

  function directReply(msg: Uint8Array): Uint8Array {
    tick();
    const globals = (msg[5] | (msg[6] << 8)) & 0x3ff;
    const g = new Uint8Array(globals);
    const dv = new DataView(g.buffer);
    const setStr = (i: number, s: string, len: number) => {
      const e = new TextEncoder().encode(s).subarray(0, len - 1);
      g.set(e, i);
    };
    let at = 7;
    const p = (): Par => {
      const [r, n] = readPar(msg, at);
      at = n;
      return r;
    };
    const c = (x: Par) => (x.k === 'c' ? x.v : 0);
    const gi = (x: Par) => (x.k === 'g' ? (x as { i: number }).i : -1);
    const dev = (n: number) => (n < 4 ? { s: state.sensors[n] } : n >= 16 && n < 20 ? { m: state.motors[n - 16] } : {});
    let ok = true;
    let loaded = '';
    while (at < msg.length) {
      const o = msg[at++];
      if (o === op.COM_GET) {
        const s = c(p());
        if (s === sub.GET_BRICKNAME) { const len = c(p()); setStr(gi(p()), state.name, len); } else ok = false;
      } else if (o === op.UI_READ) {
        const s = c(p());
        if (s === sub.GET_FW_VERS) { const len = c(p()); setStr(gi(p()), 'V1.10E', len); }
        else if (s === sub.GET_LBATT) g[gi(p())] = 78;
        else if (s === sub.GET_VBATT) dv.setFloat32(gi(p()), 7.62, true);
        else ok = false;
      } else if (o === op.INPUT_DEVICE) {
        const s = c(p());
        if (s === sub.GET_TYPEMODE) {
          p();
          const d = dev(c(p()));
          const tI = gi(p()), mI = gi(p());
          g[tI] = d.s ? d.s.type : d.m ? d.m.type : 126;
          g[mI] = d.s ? d.s.mode : 0;
        } else if (s === sub.READY_SI) {
          p();
          const d = dev(c(p()));
          p();
          const mode = c(p());
          const n = c(p());
          for (let k = 0; k < n; k++) {
            const at2 = gi(p());
            if (d.s && mode >= 0) d.s.mode = mode;
            const v = d.s && d.s.type !== 126 ? d.s.value(d.s.mode, Date.now()) : d.m && d.m.type !== 126 ? Math.round(d.m.deg) : NaN;
            dv.setFloat32(at2, v, true);
          }
        } else if (s === sub.CLR_ALL) p();
        else ok = false;
      } else if (o === op.OUTPUT_SPEED || o === op.OUTPUT_POWER) {
        p();
        const bits = c(p()), sp = c(p());
        state.motors.forEach((m, i) => { if (bits & (1 << i)) m.speed = sp; });
      } else if (o === op.OUTPUT_START) {
        p();
        const bits = c(p());
        state.motors.forEach((m, i) => { if (bits & (1 << i)) m.on = true; });
      } else if (o === op.OUTPUT_STOP) {
        p();
        const bits = c(p());
        p();
        state.motors.forEach((m, i) => { if (bits & (1 << i)) m.on = false; });
      } else if (o === op.OUTPUT_CLR_COUNT) {
        p();
        const bits = c(p());
        state.motors.forEach((m, i) => { if (bits & (1 << i)) m.deg = 0; });
      } else if (o === op.PROGRAM_STOP) {
        p();
        state.running = null;
      } else if (o === op.FILE) {
        const s = c(p());
        if (s === sub.LOAD_IMAGE) {
          p();
          const name = p();
          p();
          p();
          const path = name.k === 's' ? name.s : '';
          if (!state.files.has(path)) ok = false;
          else loaded = path;
        } else ok = false;
      } else if (o === op.PROGRAM_START) {
        p();
        p();
        p();
        p();
        if (!loaded) ok = false;
        else state.running = loaded;
      } else if (o === op.PROGRAM_INFO) {
        const s = c(p());
        if (s === sub.GET_STATUS) {
          p();
          g[gi(p())] = state.running ? 0x10 : 0x40;
        } else ok = false;
      } else { ok = false; break; }
    }
    return reply(msg, ok ? T.R_DIRECT : T.R_DIRECT_ERROR, Array.from(g));
  }

  function systemReply(msg: Uint8Array): Uint8Array {
    const cmd = msg[5];
    const body = msg.subarray(6);
    const str = (b: Uint8Array) => new TextDecoder().decode(b.subarray(0, b.indexOf(0) < 0 ? b.length : b.indexOf(0)));
    if (cmd === SYS.LIST_FILES) {
      let path = str(body.subarray(2));
      if (!path.endsWith('/')) path += '/';
      const seen = new Set<string>();
      const lines: string[] = [];
      for (const [f, size] of state.files) {
        if (!f.startsWith(path)) continue;
        const rest = f.slice(path.length);
        const k = rest.indexOf('/');
        if (k >= 0) {
          const d = rest.slice(0, k);
          if (!seen.has(d)) { seen.add(d); lines.push(d + '/'); }
        } else lines.push(`${'0'.repeat(32)} ${size.toString(16).toUpperCase().padStart(8, '0')} ${rest}`);
      }
      const known = [...state.files.keys()].some((f) => f.startsWith(path));
      if (!known && path !== '../prjs/') return reply(msg, T.R_SYSTEM_ERROR, [cmd, 0x0a, 0, 0, 0, 0, 0xff]);
      const text = new TextEncoder().encode(['./', '../', ...lines].join('\n') + '\n');
      const n = text.length;
      return reply(msg, T.R_SYSTEM, [cmd, 0x08, n & 0xff, (n >> 8) & 0xff, 0, 0, 0, ...text]);
    }
    if (cmd === SYS.BEGIN_DOWNLOAD) {
      const size = body[0] | (body[1] << 8) | (body[2] << 16) | (body[3] << 24);
      const path = str(body.subarray(4));
      if (!path.startsWith('../prjs/')) return reply(msg, T.R_SYSTEM_ERROR, [cmd, 0x06, 0]);
      const h = ++handles;
      dl.set(h, { path, size, parts: [] });
      return reply(msg, T.R_SYSTEM, [cmd, 0, h]);
    }
    if (cmd === SYS.CONTINUE_DOWNLOAD) {
      const h = body[0];
      const d = dl.get(h);
      if (!d) return reply(msg, T.R_SYSTEM_ERROR, [cmd, 0x01, h]);
      d.parts.push(...body.subarray(1));
      if (d.parts.length < d.size) return reply(msg, T.R_SYSTEM, [cmd, 0, h]);
      dl.delete(h);
      state.files.set(d.path, d.size);
      (state.blobs ??= new Map()).set(d.path, new Uint8Array(d.parts));
      return reply(msg, T.R_SYSTEM, [cmd, 0x08, h]);
    }
    if (cmd === SYS.DELETE_FILE) {
      const path = str(body);
      if (state.files.delete(path)) return reply(msg, T.R_SYSTEM, [cmd, 0]);
      // 빈 폴더
      const dir = path.endsWith('/') ? path : path + '/';
      if (![...state.files.keys()].some((f) => f.startsWith(dir))) return reply(msg, T.R_SYSTEM, [cmd, 0]);
      return reply(msg, T.R_SYSTEM_ERROR, [cmd, 0x0a]);
    }
    return reply(msg, T.R_SYSTEM_ERROR, [cmd, 0x0a]);
  }

  function reply(msg: Uint8Array, type: number, body: number[]): Uint8Array {
    const len = body.length + 3;
    return new Uint8Array([len & 0xff, (len >> 8) & 0xff, msg[2], msg[3], type, ...body]);
  }

  const t: Transport = {
    kind: 'sim',
    async send(msg) {
      if (closed) throw new Error(L('연결이 끊겼어요.', 'Disconnected.'));
      await new Promise((r) => setTimeout(r, latencyMs));
      const type = msg[4] & 0x7f;
      const r = type === 0 ? directReply(msg) : systemReply(msg);
      if (counterOf(r) !== counterOf(msg)) throw new Error(L('카운터', 'Counter mismatch'));
      return r;
    },
    async post(msg) {
      if ((msg[4] & 0x7f) === 0) directReply(msg);
    },
    async close() {
      closed = true;
    },
  };
  return t;
}
