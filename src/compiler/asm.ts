// 어셈블러 — 명령 이름 + 인자 → 바이트코드, 오브젝트들 → .rbf 이미지.
// 근거: 펌웨어 소스 bytecodes.h(LC0 · LV0 · GV0 …), lmstypes.h(IMGHEAD · OBJHEAD), validate.c(오브젝트 순서 · 끝맺음).
import { OPS, SUBS } from './opcodes.gen';
import { L } from '../i18n';

/** 값 꼴 — b DATA8 · h DATA16 · w DATA32 · f DATAF · s 문자열(바이트 줄) · a 배열 핸들(DATA16) */
export type Ty = 'b' | 'h' | 'w' | 'f' | 's' | 'a';

export const TY_SIZE: Record<Ty, number> = { b: 1, h: 2, w: 4, f: 4, s: 1, a: 2 };

/** 변수 — 전역(g) 또는 지역 */
export interface Var {
  g: boolean;
  off: number;
  ty: Ty;
  /** 바이트 수(문자열은 길이) */
  size: number;
  name?: string;
}

export interface Label {
  id: number;
  at?: number;
}

/** 꼴을 정한 상수(CALL · 값 여러 개 뒤처럼 꼴을 표에서 모를 때) */
export interface Const {
  c: number;
  k: 'b' | 'h' | 'w' | 'f';
}

export type Arg = number | boolean | Var | Const | { str: string } | { lab: Label } | { hnd: Var };

export function isVar(a: unknown): a is Var {
  return typeof a === 'object' && a !== null && 'off' in a && 'g' in a;
}

const enc = new TextEncoder();

/** 정수 상수 — 가장 짧은 꼴 (LC0 −31..31, LC1, LC2, LC4) */
export function lcBytes(v: number): number[] {
  v = Math.trunc(v);
  if (v >= -31 && v <= 31) return [v & 0x3f];
  if (v >= -128 && v <= 127) return [0x81, v & 0xff];
  if (v >= -32768 && v <= 32767) return [0x82, v & 0xff, (v >> 8) & 0xff];
  return [0x83, v & 0xff, (v >> 8) & 0xff, (v >> 16) & 0xff, (v >>> 24) & 0xff];
}

const f32 = new DataView(new ArrayBuffer(4));
/** 실수 상수 — IEEE 754 비트를 LC4 로 (0 은 LC0) */
export function lcfBytes(v: number): number[] {
  if (v === 0 && !Object.is(v, -0)) return [0];
  f32.setFloat32(0, v, true);
  return [0x83, f32.getUint8(0), f32.getUint8(1), f32.getUint8(2), f32.getUint8(3)];
}

/** 변수 참조 — LV0/GV0(0~31) · LV1/GV1 · LV2/GV2 · LV4/GV4, 핸들이면 0x10 */
export function varBytes(v: Var, handle = false): number[] {
  const i = v.off;
  const base = 0x40 | (v.g ? 0x20 : 0);
  if (i < 32 && !handle) return [base | i];
  const long = 0x80 | 0x40 | (v.g ? 0x20 : 0) | (handle ? 0x10 : 0);
  if (i < 256) return [long | 1, i];
  if (i < 65536) return [long | 2, i & 0xff, i >> 8];
  return [long | 3, i & 0xff, (i >> 8) & 0xff, (i >> 16) & 0xff, (i >>> 24) & 0xff];
}

export function strBytes(s: string): number[] {
  return [0x84, ...enc.encode(s), 0];
}

/** 'UI_DRAW.TEXT' → [opcode, 서브코드?, 파라미터 꼴들] */
export function opInfo(name: string): { code: number; sub?: number; pars: string[] } {
  const [o, s] = name.split('.');
  const op = OPS[o];
  if (!op) throw new Error(L(`모르는 명령 ${o}`, `Unknown opcode ${o}`));
  const st = op.pars.find((p) => p.startsWith('S:'));
  if (!st) {
    if (s) throw new Error(L(`${o} 에는 서브코드가 없어요`, `${o} takes no subcode`));
    return { code: op.code, pars: op.pars };
  }
  if (!s) throw new Error(L(`${o} 에는 서브코드가 필요해요`, `${o} needs a subcode`));
  const table = SUBS[st.slice(2)];
  const sub = table?.[s];
  if (!sub) throw new Error(L(`모르는 서브코드 ${o}.${s}`, `Unknown subcode ${o}.${s}`));
  // 서브코드 앞의 파라미터(예: INPUT_DEVICE 는 없음, UI_DRAW 도 없음) — 'S' 앞의 'b' 가 서브코드 자리
  const before = op.pars.slice(0, op.pars.indexOf('S') - 1);
  return { code: op.code, sub: sub.code, pars: [...before, ...sub.pars] };
}

export class Code {
  bytes: number[] = [];
  /** 라벨 고칠 자리: [바이트 위치(LC2 다음 2바이트), 라벨, 기준 위치] */
  private fix: { at: number; lab: Label }[] = [];
  private static labels = 0;

  get length(): number {
    return this.bytes.length;
  }

  label(): Label {
    return { id: ++Code.labels };
  }

  mark(l: Label): void {
    l.at = this.bytes.length;
  }

  raw(...b: number[]): void {
    this.bytes.push(...b);
  }

  private arg(a: Arg, kind: string): void {
    if (typeof a === 'boolean') a = a ? 1 : 0;
    if (typeof a === 'number') {
      this.bytes.push(...(kind === 'f' ? lcfBytes(a) : lcBytes(a)));
      return;
    }
    if (isVar(a)) {
      this.bytes.push(...varBytes(a));
      return;
    }
    if ('c' in a) {
      this.bytes.push(...(a.k === 'f' ? lcfBytes(a.c) : lcBytes(a.c)));
      return;
    }
    if ('str' in a) {
      this.bytes.push(...strBytes(a.str));
      return;
    }
    if ('hnd' in a) {
      this.bytes.push(...varBytes(a.hnd, true));
      return;
    }
    if ('lab' in a) {
      // 오프셋은 늘 LC2 — 나중에 고침(명령 끝 기준)
      this.bytes.push(0x82, 0, 0);
      this.fix.push({ at: this.bytes.length - 2, lab: a.lab });
      return;
    }
    throw new Error(L('모르는 인자', 'Unknown argument'));
  }

  /** 명령 하나. 이름은 'ADDF' 또는 'UI_DRAW.TEXT' */
  op(name: string, ...args: Arg[]): void {
    const info = opInfo(name);
    this.bytes.push(info.code);
    if (info.sub !== undefined) this.bytes.push(...lcBytes(info.sub));
    let i = 0;
    for (const k of info.pars) {
      if (k === 'n') {
        // 뒤에 올 값 개수 + 값들(꼴은 인자가 정함)
        const rest = args.slice(i);
        this.bytes.push(...lcBytes(rest.length));
        for (const r of rest) this.arg(r, 'v');
        return;
      }
      if (k === 'V') {
        // 앞 파라미터 값만큼 값이 더 옴 — 남은 인자 그대로
        for (const r of args.slice(i)) this.arg(r, 'v');
        return;
      }
      if (i >= args.length) throw new Error(L(`${name}: 인자가 모자라요 (${info.pars.join(',')})`, `${name}: too few arguments (${info.pars.join(',')})`));
      this.arg(args[i++], k);
    }
    if (i !== args.length) throw new Error(L(`${name}: 인자가 많아요 (${args.length} > ${i})`, `${name}: too many arguments (${args.length} > ${i})`));
  }

  /** 라벨 오프셋 채우기 — JR 류는 오프셋이 마지막 파라미터라 '그 2바이트 다음' 기준 */
  finish(): number[] {
    for (const f of this.fix) {
      if (f.lab.at === undefined) throw new Error(L('자리를 정하지 않은 라벨', 'Label was never placed'));
      const d = f.lab.at - (f.at + 2);
      if (d < -32768 || d > 32767) throw new Error(L('점프가 너무 멀어요', 'Jump is too far'));
      this.bytes[f.at] = d & 0xff;
      this.bytes[f.at + 1] = (d >> 8) & 0xff;
    }
    this.fix = [];
    return this.bytes;
  }
}

/** 변수 자리 나누기 — 꼴마다 정렬(DATA16 2 · DATA32/F 4) */
export class Frame {
  size = 0;
  constructor(private g: boolean) {}
  alloc(ty: Ty, size = TY_SIZE[ty], name?: string): Var {
    const al = ty === 'h' || ty === 'a' ? 2 : ty === 'w' || ty === 'f' ? 4 : 1;
    this.size = Math.ceil(this.size / al) * al;
    const v: Var = { g: this.g, off: this.size, ty, size, name };
    this.size += size;
    return v;
  }
}

/** SUBCALL 파라미터 꼴 바이트 (CALLPAR_IN 0x80 · OUT 0x40 | DATA 꼴) */
export const CALLPAR = { in: 0x80, out: 0x40 };
const DATA_NO: Record<Ty, number> = { b: 0, h: 1, w: 2, f: 3, s: 4, a: 1 };
export function callPar(dir: 'in' | 'out' | 'io', ty: Ty): number {
  const d = dir === 'in' ? CALLPAR.in : dir === 'out' ? CALLPAR.out : CALLPAR.in | CALLPAR.out;
  return d | DATA_NO[ty];
}

export interface ObjDef {
  kind: 'thread' | 'sub';
  code: Code;
  locals: number;
  /** SUBCALL: 파라미터 꼴 + 문자열 길이 */
  params?: { dir: 'in' | 'out' | 'io'; ty: Ty; size?: number }[];
}

export const IMAGE_VERSION = 109; // 1.09 — 펌웨어 BYTECODE_VERSION

/** 오브젝트들 → .rbf (오브젝트 번호는 1부터, 코드도 번호 순서대로 이어 붙임) */
export function buildImage(objs: ObjDef[], globals: number): Uint8Array {
  const headSize = 16 + objs.length * 12;
  const bodies = objs.map((o) => {
    const pre: number[] = [];
    if (o.kind === 'sub') {
      const ps = o.params ?? [];
      pre.push(ps.length);
      for (const p of ps) {
        pre.push(callPar(p.dir, p.ty));
        if (p.ty === 's') pre.push(p.size ?? 0);
      }
    }
    return [...pre, ...o.code.finish()];
  });
  const total = headSize + bodies.reduce((s, b) => s + b.length, 0);
  const out = new Uint8Array(total);
  const dv = new DataView(out.buffer);
  out.set([0x4c, 0x45, 0x47, 0x4f]); // LEGO
  dv.setUint32(4, total, true);
  dv.setUint16(8, IMAGE_VERSION, true);
  dv.setUint16(10, objs.length, true);
  dv.setUint32(12, globals, true);
  let off = headSize;
  objs.forEach((o, i) => {
    const h = 16 + i * 12;
    dv.setUint32(h, off, true);
    dv.setUint16(h + 4, 0, true); // owner
    dv.setUint16(h + 6, o.kind === 'sub' ? 1 : 0, true); // trigger: SUBCALL 1
    dv.setUint32(h + 8, o.locals, true);
    out.set(bodies[i], off);
    off += bodies[i].length;
  });
  return out;
}
