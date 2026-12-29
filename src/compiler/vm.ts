// 시험용 가상 기계 — 우리가 만든 .rbf 를 펌웨어 규칙대로 돌려 본다(계산 · 흐름 · 내 블록 · 배열 · 글 · 스레드).
// 모터 · 센서 · 화면 · 소리 명령은 기록만 하고(hw), 센서 값은 sensor() 로 받는다.
import { type Image, type Ins, type Par, disasm } from './disasm';
import { OPS, SUBS } from './opcodes.gen';
import { L } from '../i18n';

export interface HwCall {
  t: number;
  name: string;
  args: (number | string)[];
  /** 데이지체인 층(이어 붙인 브릭의 센서 읽기만, 0 이면 없음) */
  layer?: number;
}

/** 가상 브릭 — 장치 명령을 받아 화면 · 모터 · 소리를 움직이고, 모터 · 버튼 값을 돌려줌 */
export interface VmIo {
  hw(name: string, args: (number | string)[]): void;
  /** OUTPUT_READY · SOUND_READY — 아직 끝나지 않았으면 true(그 스레드는 기다림) */
  busy?(name: string, args: (number | string)[]): boolean;
  /** 모터 각도(포트 0 ~ 3) */
  count?(port: number): number;
  /** 모터 속도(%) */
  speed?(port: number): number;
  /** 버튼(펌웨어 번호) — bumped 면 눌렀다 뗀 적(읽으면 지움) */
  button?(id: number, bumped: boolean): boolean;
  /** 터치 센서 누른 횟수 */
  bumps?(port: number): number;
  /** 꽂힌 장치 종류(포트 16 ~ 19 = 모터 A ~ D, 7 큰 모터 · 8 중간 모터) */
  type?(port: number): number;
}

/** 글을 받는 자리 */
const STR_AT: Record<string, number> = { 'UI_DRAW.TEXT': 3, 'UI_DRAW.BMPFILE': 3, 'SOUND.PLAY': 1, 'SOUND.REPEAT': 1 };

interface Frame {
  obj: number;
  pc: number;
  mem: DataView;
  /** CALL 이 끝나면 돌려줄 출력 자리 */
  outs?: { par: Par; ty: number }[];
  caller?: Frame;
}

interface Thread {
  id: number;
  frame: Frame | null;
  done: boolean;
  /** 기다리는 스레드 · 시각 */
  waitObj?: number;
  until?: number;
}

const f32 = new DataView(new ArrayBuffer(4));
function bitsToF(i: number): number {
  f32.setInt32(0, i, true);
  return f32.getFloat32(0, true);
}

export class Vm {
  img: Image;
  G: DataView;
  /** 오브젝트 → 명령 목록 · 위치 → 순번 */
  private code: Ins[][] = [];
  private index: Map<number, number>[] = [];
  threads: Thread[] = [];
  hw: HwCall[] = [];
  /** 가짜 시계(ms) */
  now = 0;
  arrays = new Map<number, { f: boolean; w?: boolean; v: number[] }>();
  private nextHandle = 1;
  steps = 0;
  sensor: (port: number, mode: number) => number = () => 0;
  /** I2C 센서(Pixy2 등) — 쓴 바이트(맨 앞은 주소) → 읽을 n 바이트(0 ~ 255) */
  iic: (port: number, write: number[], n: number) => number[] = () => [];
  io?: VmIo;
  random: (lo: number, hi: number) => number = (lo) => lo;
  stopped = false;
  /** 메시지 상자(번호 → 이름 · 꼴 · 값 · 받은 수 · 읽은 수) */
  boxes = new Map<number, { name: string; type: number; v: number | string; w: number; r: number }>();
  /** 보낸 메시지(시험에서 확인) */
  sent: { brick: string; name: string; v: number | string }[] = [];
  /** 모터 명령 기록 — 이름 · 브릭 층(0 = 연결한 브릭, 1~3 = 데이지체인) · 포트 비트 */
  outputs: { name: string; layer: number; nos: number; t: number }[] = [];
  /** 파일(이름 → 내용) · 열린 핸들 */
  files = new Map<string, string>();
  private fh = new Map<number, { name: string; pos: number; write: boolean }>();
  private nextFh = 1;

  /** 다른 브릭에서 메시지가 온 것처럼 */
  deliver(name: string, v: number | string): void {
    for (const b of this.boxes.values()) if (b.name === name) {
      b.v = v;
      b.w++;
    }
  }

  constructor(rbf: Uint8Array) {
    this.img = disasm(rbf);
    this.G = new DataView(new ArrayBuffer(Math.max(4, this.img.globals) + 64));
    for (const o of this.img.objs) {
      this.code[o.index] = o.code;
      this.index[o.index] = new Map(o.code.map((x, i) => [x.at, i]));
    }
  }

  private frame(obj: number): Frame {
    const o = this.img.objs[obj - 1];
    return { obj, pc: 0, mem: new DataView(new ArrayBuffer(o.locals + 64)) };
  }

  /** 끝날 때까지(또는 limit 걸음) 돌림 */
  run(limit = 1e6, timeLimit = 1e7, keep = false): void {
    if (!keep || !this.threads.length) this.threads = [{ id: 1, frame: this.frame(1), done: false }];
    limit += keep ? this.steps : 0;
    while (!this.stopped && this.steps < limit) {
      const live = this.threads.filter((t) => !t.done);
      if (!live.length) return;
      let moved = false;
      for (const t of live) {
        if (t.until !== undefined) {
          if (this.now < t.until) continue;
          t.until = undefined;
        }
        if (t.waitObj !== undefined) {
          const w = this.threads.find((x) => x.id === t.waitObj && !x.done);
          if (w) continue;
          t.waitObj = undefined;
        }
        // 한 번에 몇 걸음씩(펌웨어도 명령 묶음마다 스레드를 바꿈)
        for (let i = 0; i < 50 && !t.done && t.until === undefined && t.waitObj === undefined; i++) {
          this.step(t);
          moved = true;
          if (this.stopped) return;
        }
      }
      if (!moved) {
        // 모두 시간을 기다림 — 시계를 앞으로
        const next = Math.min(...live.map((t) => t.until ?? Infinity));
        if (!Number.isFinite(next)) throw new Error(L('모든 스레드가 멈췄어요(교착)', 'All threads are stuck (deadlock)'));
        // 실제 시간에 맞춰 돌릴 때(가상 브릭) — 그 시각까지만
        if (next > timeLimit) {
          this.now = Math.max(this.now, timeLimit);
          return;
        }
        this.now = next;
      }
      this.now += 0.01;
      if (this.now > timeLimit) return;
    }
  }

  // ── 값 읽기 · 쓰기 ─────────────────────────────

  private mem(f: Frame, p: Par): DataView {
    if (p.k !== 'var') throw new Error(L('변수가 아니에요', 'Not a variable'));
    return p.g ? this.G : f.mem;
  }
  private off(p: Par): number {
    if (p.k !== 'var') throw new Error(L('변수가 아니에요', 'Not a variable'));
    return p.i;
  }
  /** 정수(b h w) */
  int(f: Frame, p: Par, ty: string): number {
    if (p.k === 'c') return p.v;
    if (p.k === 's') throw new Error(L('글을 숫자로 읽었어요', 'Read text as a number'));
    const m = this.mem(f, p);
    if (ty === 'b') return m.getInt8(p.i);
    if (ty === 'h') return m.getInt16(p.i, true);
    return m.getInt32(p.i, true);
  }
  float(f: Frame, p: Par): number {
    if (p.k === 'c') return bitsToF(p.v);
    if (p.k === 's') throw new Error(L('글을 숫자로 읽었어요', 'Read text as a number'));
    return this.mem(f, p).getFloat32(p.i, true);
  }
  setInt(f: Frame, p: Par, ty: string, v: number): void {
    const m = this.mem(f, p);
    if (ty === 'b') m.setInt8(this.off(p), v);
    else if (ty === 'h') m.setInt16(this.off(p), v, true);
    else m.setInt32(this.off(p), v, true);
  }
  setFloat(f: Frame, p: Par, v: number): void {
    this.mem(f, p).setFloat32(this.off(p), v, true);
  }
  str(f: Frame, p: Par): string {
    if (p.k === 's') return p.v;
    if (p.k !== 'var') throw new Error(L('글 자리가 아니에요', 'Not a text slot'));
    const m = this.mem(f, p);
    let s = '';
    for (let i = p.i; i < m.byteLength && m.getUint8(i); i++) s += String.fromCharCode(m.getUint8(i));
    return s;
  }
  setStr(f: Frame, p: Par, s: string): void {
    if (p.k !== 'var') throw new Error(L('글 자리가 아니에요', 'Not a text slot'));
    const m = this.mem(f, p);
    const b = new TextEncoder().encode(s);
    for (let i = 0; i < b.length; i++) m.setUint8(p.i + i, b[i]);
    m.setUint8(p.i + b.length, 0);
  }
  /** 전역 변수 실수(시험에서 읽기) */
  gf(off: number): number {
    return this.G.getFloat32(off, true);
  }

  private val(f: Frame, p: Par, ty: string): number | string {
    if (ty === 'f') return this.float(f, p);
    if (ty === 's' || p.k === 's') return this.str(f, p);
    return this.int(f, p, ty);
  }

  // ── 한 걸음 ─────────────────────────────

  private step(t: Thread): void {
    const f = t.frame!;
    const list = this.code[f.obj];
    const ins = list[f.pc];
    if (!ins) throw new Error(L(`오브젝트 ${f.obj}: 코드 밖(${f.pc})`, `Object ${f.obj}: outside code (${f.pc})`));
    this.steps++;
    f.pc++;
    const P = ins.pars;
    const jump = () => {
      const i = this.index[f.obj].get(ins.jump!);
      if (i === undefined) throw new Error(L('점프 자리 없음', 'Missing jump target'));
      f.pc = i;
    };
    const F = (i: number) => this.float(f, P[i]);
    const I = (i: number, ty = 'w') => this.int(f, P[i], ty);
    const n = ins.name;
    if (/^OUTPUT_(SPEED|POWER|START|STOP|TIME_SPEED|STEP_SPEED|TIME_SYNC|STEP_SYNC|TIME_POWER|STEP_POWER|CLR_COUNT|RESET)$/.test(n)) this.outputs.push({ name: n, layer: I(0, 'b'), nos: I(1, 'b'), t: this.now });

    // 계산 — 이름 끝 꼴(8 16 32 F)
    let m = /^(ADD|SUB|MUL|DIV|AND|OR|XOR)(8|16|32|F)$/.exec(n);
    if (m) {
      const ty = m[2] === 'F' ? 'f' : m[2] === '8' ? 'b' : m[2] === '16' ? 'h' : 'w';
      if (ty === 'f') {
        const a = F(0);
        const b = F(1);
        const r = m[1] === 'ADD' ? a + b : m[1] === 'SUB' ? a - b : m[1] === 'MUL' ? a * b : a / b;
        this.setFloat(f, P[2], r);
      } else {
        const a = I(0, ty);
        const b = I(1, ty);
        const r =
          m[1] === 'ADD' ? a + b : m[1] === 'SUB' ? a - b : m[1] === 'MUL' ? a * b : m[1] === 'DIV' ? (b ? Math.trunc(a / b) : 0) : m[1] === 'AND' ? a & b : m[1] === 'OR' ? a | b : a ^ b;
        this.setInt(f, P[2], ty, r);
      }
      return;
    }
    m = /^MOVE(8|16|32|F)_(8|16|32|F)$/.exec(n);
    if (m) {
      const tyOf = (x: string) => (x === 'F' ? 'f' : x === '8' ? 'b' : x === '16' ? 'h' : 'w');
      const a = tyOf(m[1]);
      const b = tyOf(m[2]);
      const v = a === 'f' ? F(0) : I(0, a);
      if (b === 'f') this.setFloat(f, P[1], v);
      else this.setInt(f, P[1], b, Math.trunc(Number.isFinite(v) ? v : 0));
      return;
    }
    m = /^(CP|JR)_(LT|GT|EQ|NEQ|LTEQ|GTEQ)(8|16|32|F)$/.exec(n);
    if (m) {
      const ty = m[3] === 'F' ? 'f' : m[3] === '8' ? 'b' : m[3] === '16' ? 'h' : 'w';
      const a = ty === 'f' ? F(0) : I(0, ty);
      const b = ty === 'f' ? F(1) : I(1, ty);
      const c = m[2];
      const r = c === 'LT' ? a < b : c === 'GT' ? a > b : c === 'EQ' ? a === b : c === 'NEQ' ? a !== b : c === 'LTEQ' ? a <= b : a >= b;
      if (m[1] === 'CP') this.setInt(f, P[2], 'b', r ? 1 : 0);
      else if (r) jump();
      return;
    }
    switch (n) {
      case 'JR':
        jump();
        return;
      case 'JR_TRUE':
        if (I(0, 'b')) jump();
        return;
      case 'JR_FALSE':
        if (!I(0, 'b')) jump();
        return;
      case 'NOP':
        return;
      case 'OBJECT_END':
        if (f.caller) throw new Error(L('SUBCALL 이 RETURN 없이 끝났어요', 'SUBCALL ended without RETURN'));
        t.done = true;
        t.frame = null;
        return;
      case 'RETURN': {
        const c = f.caller!;
        // 출력 파라미터 돌려주기
        const o = this.img.objs[f.obj - 1];
        let off = 0;
        let k = 0;
        for (const ty of o.params) {
          const d = ty & 0x0f;
          const al = d === 1 ? 2 : d === 2 || d === 3 ? 4 : 1;
          off = Math.ceil(off / al) * al;
          if (ty & 0x40) {
            const out = f.outs![k];
            if (d === 3) this.setFloat(c, out.par, f.mem.getFloat32(off, true));
            else if (d === 4) {
              let s = '';
              for (let i = off; f.mem.getUint8(i); i++) s += String.fromCharCode(f.mem.getUint8(i));
              this.setStr(c, out.par, s);
            } else this.setInt(c, out.par, d === 0 ? 'b' : d === 1 ? 'h' : 'w', d === 0 ? f.mem.getInt8(off) : d === 1 ? f.mem.getInt16(off, true) : f.mem.getInt32(off, true));
          }
          k++;
          off += d === 0 ? 1 : d === 1 ? 2 : d === 4 ? o.sizes[k - 1] : 4;
        }
        t.frame = c;
        return;
      }
      case 'CALL': {
        const id = I(0, 'h');
        const cnt = I(1, 'b');
        const o = this.img.objs[id - 1];
        if (!o?.sub) throw new Error(L(`CALL ${id}: SUBCALL 이 아니에요`, `CALL ${id}: not a SUBCALL`));
        if (cnt !== o.params.length) throw new Error(L(`CALL ${id}: 파라미터 수가 달라요 (${cnt} ≠ ${o.params.length})`, `CALL ${id}: wrong parameter count (${cnt} ≠ ${o.params.length})`));
        // 다른 스레드가 부르는 중이면 끝날 때까지 기다림(펌웨어와 같음)
        if (this.threads.some((x) => x !== t && inUse(x.frame, id))) {
          f.pc--;
          t.until = this.now;
          return;
        }
        const nf = this.frame(id);
        nf.caller = f;
        nf.outs = [];
        let off = 0;
        o.params.forEach((ty, k) => {
          const d = ty & 0x0f;
          const al = d === 1 ? 2 : d === 2 || d === 3 ? 4 : 1;
          off = Math.ceil(off / al) * al;
          const par = P[2 + k];
          if (ty & 0x80) {
            if (d === 3) nf.mem.setFloat32(off, this.float(f, par), true);
            else if (d === 4) {
              const s = this.str(f, par);
              for (let i = 0; i < s.length; i++) nf.mem.setUint8(off + i, s.charCodeAt(i));
              nf.mem.setUint8(off + s.length, 0);
            } else if (d === 0) nf.mem.setInt8(off, this.int(f, par, 'b'));
            else if (d === 1) nf.mem.setInt16(off, this.int(f, par, 'h'), true);
            else nf.mem.setInt32(off, this.int(f, par, 'w'), true);
          }
          nf.outs!.push({ par, ty });
          off += d === 0 ? 1 : d === 1 ? 2 : d === 4 ? o.sizes[k] : 4;
        });
        t.frame = nf;
        return;
      }
      case 'OBJECT_START': {
        const id = I(0, 'h');
        this.threads.push({ id, frame: this.frame(id), done: false });
        return;
      }
      case 'OBJECT_WAIT':
        t.waitObj = I(0, 'h');
        return;
      case 'PROGRAM_STOP':
        this.stopped = true;
        return;
      case 'TIMER_READ':
        this.setInt(f, P[0], 'w', Math.floor(this.now));
        return;
      case 'TIMER_WAIT':
        this.setInt(f, P[1], 'w', Math.floor(this.now) + I(0));
        return;
      case 'TIMER_READY':
        t.until = I(0);
        return;
      case 'RANDOM':
        this.setInt(f, P[2], 'h', this.random(I(0, 'h'), I(1, 'h')));
        return;
      case 'READ8':
        this.setInt(f, P[2], 'b', this.mem(f, P[0]).getInt8(this.off(P[0]) + I(1, 'b')));
        return;
      case 'WRITE8':
        this.mem(f, P[2]).setInt8(this.off(P[2]) + I(1, 'b'), I(0, 'b'));
        return;
      case 'ARRAY_READ': {
        const a = this.arr(I(0, 'h'));
        const v = a.v[I(1)] ?? 0;
        if (a.f) this.setFloat(f, P[2], v);
        else this.setInt(f, P[2], a.w ? 'w' : 'b', v);
        return;
      }
      case 'ARRAY_WRITE': {
        const a = this.arr(I(0, 'h'));
        const i = I(1);
        a.v[i] = a.f ? F(2) : I(2, a.w ? 'w' : 'b');
        for (let k = 0; k < i; k++) a.v[k] ??= 0;
        return;
      }
      case 'OUTPUT_TEST': {
        const args = [I(0, 'b'), I(1, 'b')];
        this.setInt(f, P[2], 'b', this.io?.busy?.('OUTPUT_READY', args) ? 1 : 0);
        if (!this.io?.busy?.('OUTPUT_READY', args)) this.hw.push({ t: this.now, name: 'OUTPUT_READY', args });
        else t.until = this.now + 2;
        return;
      }
      case 'OUTPUT_READY':
      case 'SOUND_READY': {
        const args = P.map((p) => this.val(f, p, 'w'));
        if (this.io?.busy?.(n, args)) {
          // 아직 도는 중 — 조금 뒤 다시
          f.pc--;
          t.until = this.now + 2;
          return;
        }
        this.hw.push({ t: this.now, name: n, args });
        return;
      }
      case 'OUTPUT_GET_COUNT':
        this.setInt(f, P[2], 'w', Math.round(this.io?.count?.(I(1, 'b')) ?? 0));
        return;
      case 'OUTPUT_READ':
        this.setInt(f, P[2], 'b', Math.round(this.io?.speed?.(I(1, 'b')) ?? 0));
        this.setInt(f, P[3], 'w', Math.round(this.io?.count?.(I(1, 'b')) ?? 0));
        return;
    }
    if (n.startsWith('MATH.')) {
      const s = n.slice(5);
      const deg = Math.PI / 180;
      if (s === 'MOD' || s === 'POW') {
        const a = F(0);
        const b = F(1);
        this.setFloat(f, P[2], s === 'MOD' ? a % b : Math.pow(a, b));
        return;
      }
      if (s === 'TRUNC') {
        const k = Math.pow(10, I(1, 'b'));
        this.setFloat(f, P[2], Math.trunc(F(0) * k) / k);
        return;
      }
      const x = F(0);
      const fn: Record<string, (x: number) => number> = {
        ABS: Math.abs,
        SQRT: Math.sqrt,
        FLOOR: Math.floor,
        CEIL: Math.ceil,
        ROUND: (v) => (v < 0 ? Math.ceil(v - 0.5) : Math.floor(v + 0.5)),
        NEGATE: (v) => -v,
        EXP: Math.exp,
        LOG: Math.log10,
        LN: Math.log,
        SIN: (v) => Math.sin(v * deg),
        COS: (v) => Math.cos(v * deg),
        TAN: (v) => Math.tan(v * deg),
        ASIN: (v) => Math.asin(v) / deg,
        ACOS: (v) => Math.acos(v) / deg,
        ATAN: (v) => Math.atan(v) / deg,
      };
      if (!fn[s]) throw new Error(L('모르는 MATH ', 'Unknown MATH ') + s);
      this.setFloat(f, P[1], fn[s](x));
      return;
    }
    if (n.startsWith('ARRAY.')) {
      const s = n.slice(6);
      if (s === 'CREATEF' || s === 'CREATE8' || s === 'CREATE32') {
        const h = this.nextHandle++;
        this.arrays.set(h, { f: s === 'CREATEF', w: s === 'CREATE32', v: new Array(I(0)).fill(0) });
        this.setInt(f, P[1], 'h', h);
      } else if (s === 'DELETE') this.arrays.delete(I(0, 'h'));
      else if (s === 'SIZE') this.setInt(f, P[1], 'w', this.arr(I(0, 'h')).v.length);
      else if (s === 'RESIZE') {
        const a = this.arr(I(0, 'h'));
        const len = I(1);
        while (a.v.length < len) a.v.push(0);
        a.v.length = len;
      } else if (s === 'COPY') {
        const a = this.arr(I(0, 'h'));
        this.arr(I(1, 'h')).v = [...a.v];
      } else if (s === 'INITF' || s === 'INIT8') {
        const a = this.arr(I(0, 'h'));
        const at = I(1);
        const cnt = I(2);
        for (let k = 0; k < cnt; k++) a.v[at + k] = s === 'INITF' ? F(3 + k) : I(3 + k, 'b');
      } else if (s === 'FILL') {
        const a = this.arr(I(0, 'h'));
        a.v.fill(a.f ? F(1) : I(1, 'b'));
      } else throw new Error(L('모르는 ARRAY ', 'Unknown ARRAY ') + s);
      return;
    }
    if (n.startsWith('STRINGS.')) {
      const s = n.slice(8);
      if (s === 'GET_SIZE') this.setInt(f, P[1], 'h', this.str(f, P[0]).length);
      else if (s === 'ADD') this.setStr(f, P[2], this.str(f, P[0]) + this.str(f, P[1]));
      else if (s === 'DUPLICATE') this.setStr(f, P[1], this.str(f, P[0]));
      else if (s === 'COMPARE') this.setInt(f, P[2], 'b', this.str(f, P[0]) === this.str(f, P[1]) ? 1 : 0);
      else if (s === 'STRING_TO_VALUE') this.setFloat(f, P[1], parseFloat(this.str(f, P[0]).replace(',', '.')) || 0);
      else if (s === 'NUMBER_FORMATTED') this.setStr(f, P[3], this.str(f, P[1]).replace('%d', String(I(0))));
      else if (s === 'VALUE_TO_STRING') {
        // 펌웨어: snprintf("%.*f") 뒤 0 지우기(소수 자리가 있을 때)
        const v = F(0);
        const dec = I(2, 'b');
        let out = Number.isNaN(v) ? '----' : v.toFixed(dec);
        if (dec && out.includes('.')) out = out.replace(/0+$/, '').replace(/\.$/, '');
        this.setStr(f, P[3], out);
      } else throw new Error(L('모르는 STRINGS ', 'Unknown STRINGS ') + s);
      return;
    }
    // 메시지 상자
    if (n === 'MAILBOX_OPEN') {
      const no = I(0, 'b');
      if (this.boxes.has(no)) throw new Error(L(`메시지 상자 ${no} 를 두 번 열었어요(펌웨어는 실패)`, `Mailbox ${no} opened twice (fails on the firmware)`));
      this.boxes.set(no, { name: this.str(f, P[1]), type: I(2, 'b'), v: I(2, 'b') === 4 ? '' : 0, w: 0, r: 0 });
      return;
    }
    if (n === 'MAILBOX_CLOSE') {
      this.boxes.delete(I(0, 'b'));
      return;
    }
    if (n === 'MAILBOX_WRITE') {
      const type = I(3, 'b');
      const v = type === 4 ? this.str(f, P[5]) : type === 3 ? F(5) : I(5, 'b');
      this.sent.push({ brick: this.str(f, P[0]), name: this.str(f, P[2]), v });
      return;
    }
    if (n === 'MAILBOX_READ') {
      const b = this.boxes.get(I(0, 'b'));
      if (!b) return;
      const out = P[3];
      if (b.type === 4) this.setStr(f, out, String(b.v));
      else if (b.type === 3) this.setFloat(f, out, Number(b.v));
      else this.setInt(f, out, 'b', Number(b.v));
      if (b.r !== b.w) b.r++;
      return;
    }
    if (n === 'MAILBOX_TEST') {
      const b = this.boxes.get(I(0, 'b'));
      this.setInt(f, P[1], 'b', !b || b.w === b.r ? 1 : 0);
      return;
    }
    // 파일 — 줄마다 값(구분 글자는 무시하고 줄바꿈)
    if (n === 'FILE.OPEN_APPEND' || n === 'FILE.OPEN_WRITE' || n === 'FILE.OPEN_READ') {
      const name = this.str(f, P[0]);
      const h = this.nextFh++;
      if (n === 'FILE.OPEN_WRITE') this.files.set(name, '');
      if (n !== 'FILE.OPEN_READ' && !this.files.has(name)) this.files.set(name, '');
      this.fh.set(h, { name, pos: 0, write: n !== 'FILE.OPEN_READ' });
      this.setInt(f, P[1], 'h', h);
      if (n === 'FILE.OPEN_READ') this.setInt(f, P[2], 'w', (this.files.get(name) ?? '').length);
      return;
    }
    if (n === 'FILE.WRITE_TEXT') {
      const h = this.fh.get(I(0, 'h'));
      if (!h?.write) throw new Error(L('쓰기로 열지 않은 파일에 썼어요', 'Wrote to a file not opened for writing'));
      this.files.set(h.name, (this.files.get(h.name) ?? '') + this.str(f, P[2]) + '\n');
      return;
    }
    if (n === 'FILE.READ_TEXT' || n === 'FILE.READ_VALUE') {
      const h = this.fh.get(I(0, 'h'));
      if (!h || h.write) throw new Error(L('읽기로 열지 않은 파일을 읽었어요', 'Read from a file not opened for reading'));
      const all = this.files.get(h.name) ?? '';
      const end = all.indexOf('\n', h.pos);
      const line = all.slice(h.pos, end < 0 ? all.length : end);
      h.pos = end < 0 ? all.length : end + 1;
      if (n === 'FILE.READ_TEXT') this.setStr(f, P[3], line.slice(0, I(2, 'h')));
      else this.setFloat(f, P[2], parseFloat(line) || 0);
      return;
    }
    if (n === 'FILE.CLOSE') {
      this.fh.delete(I(0, 'h'));
      return;
    }
    if (n === 'FILE.REMOVE') {
      this.files.delete(this.str(f, P[0]));
      return;
    }

    // 장치 명령 — 기록, 읽기는 sensor()
    if (n === 'INPUT_DEVICE.READY_SI') {
      const port = I(1, 'b');
      const mode = I(3, 'b');
      const cnt = I(4, 'b');
      for (let k = 0; k < cnt; k++) this.setFloat(f, P[5 + k], this.sensor(port, mode + k * 100));
      const layer = I(0, 'b');
      this.hw.push(layer ? { t: this.now, name: n, args: [port, mode], layer } : { t: this.now, name: n, args: [port, mode] });
      return;
    }
    if (n === 'INPUT_DEVICE.READY_RAW') {
      const port = I(1, 'b');
      const mode = I(3, 'b');
      const cnt = I(4, 'b');
      for (let k = 0; k < cnt; k++) this.setInt(f, P[5 + k], 'w', Math.round(this.sensor(port, mode + k * 100)));
      const layer = I(0, 'b');
      this.hw.push(layer ? { t: this.now, name: n, args: [port, mode], layer } : { t: this.now, name: n, args: [port, mode] });
      return;
    }
    if (n === 'INPUT_DEVICE.SETUP') {
      // (층, 포트, 반복, 시간, 쓸 길이, 쓸 배열, 읽을 길이, 읽을 배열) — 배열은 핸들로 받음
      const port = I(1, 'b');
      const wr = this.arr(I(5, 'h')).v.slice(0, I(4, 'b')).map((x) => x & 255);
      const nr = I(6, 'b');
      const got = this.iic(port, wr, nr);
      const rd = this.arr(I(7, 'h'));
      rd.v = Array.from({ length: nr }, (_, i) => {
        const x = (got[i] ?? 0) & 255;
        return x > 127 ? x - 256 : x;
      });
      const layer = I(0, 'b');
      this.hw.push(layer ? { t: this.now, name: n, args: [port, ...wr], layer } : { t: this.now, name: n, args: [port, ...wr] });
      return;
    }
    if (n === 'UI_BUTTON.PRESSED' || n === 'UI_BUTTON.GET_BUMBED') {
      this.setInt(f, P[1], 'b', this.io?.button?.(I(0, 'b'), n === 'UI_BUTTON.GET_BUMBED') ? 1 : 0);
      return;
    }
    if (n === 'COM_GET.CONNEC_ITEMS') {
      this.setInt(f, P[1], 'b', 1); // 늘 이어진 것으로
      return;
    }
    if (n === 'UI_READ.GET_VBATT' || n === 'UI_READ.GET_IBATT') {
      this.setFloat(f, P[0], n.endsWith('VBATT') ? 7.5 : 0.2);
      return;
    }
    if (n === 'KEEP_ALIVE') {
      this.setInt(f, P[0], 'b', 30);
      return;
    }
    if (n === 'INPUT_DEVICE.GET_TYPEMODE') {
      const port = I(1, 'b');
      this.setInt(f, P[2], 'b', this.io?.type?.(port) ?? (port >= 16 ? 7 : 0));
      this.setInt(f, P[3], 'b', 0);
      return;
    }
    if (n === 'INPUT_DEVICE.GET_BUMPS') {
      this.setFloat(f, P[2], this.io?.bumps?.(I(1, 'b')) ?? 0);
      return;
    }
    if (OPS[n.split('.')[0]] || SUBS) {
      const si = STR_AT[n];
      const args = P.map((p, i) => (p.k === 's' ? p.v : i === si ? this.str(f, p) : this.val(f, p, guessTy(n, i))));
      this.hw.push({ t: this.now, name: n, args });
      this.io?.hw(n, args);
      return;
    }
    throw new Error(L('모르는 명령 ', 'Unknown opcode ') + n);
  }

  arr(h: number): { f: boolean; w?: boolean; v: number[] } {
    const a = this.arrays.get(h);
    if (!a) throw new Error(L(`배열 핸들 ${h} 없음`, `No array handle ${h}`));
    return a;
  }

  /** 시험용 — 장치 명령 이름만 */
  hwNames(): string[] {
    return this.hw.map((x) => x.name);
  }
}

/** 그 오브젝트를 부르고 있는가(안쪽까지) */
function inUse(f: Frame | null, obj: number): boolean {
  for (let x: Frame | undefined | null = f; x; x = x.caller) if (x.obj === obj) return true;
  return false;
}

/** 기록용 값 꼴 짐작 */
function guessTy(name: string, i: number): string {
  const [o, s] = name.split('.');
  const op = OPS[o];
  let pars = op.pars;
  if (s) {
    const st = pars.find((x) => x.startsWith('S:'))!;
    const before = pars.slice(0, pars.indexOf('S') - 1);
    pars = [...before, ...SUBS[st.slice(2)][s].pars];
  }
  const k = pars[i] ?? 'w';
  return k === 'f' ? 'f' : k === 'b' || k === 'h' || k === 'w' ? k : 'w';
}
