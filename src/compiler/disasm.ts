// .rbf 풀기 — 시험 · 문제 찾기용. 펌웨어 검사(validate.c)처럼 명령표대로 끝까지 읽히는지,
// 점프가 명령 첫 바이트에 떨어지는지 본다.
import { OPS, SUBS } from './opcodes.gen';
import { L } from '../i18n';

export type Par =
  | { k: 'c'; v: number; bytes: number[] }
  | { k: 's'; v: string }
  | { k: 'var'; g: boolean; i: number; h: boolean };

export interface Ins {
  at: number;
  name: string;
  pars: Par[];
  /** 점프 대상(바이트 위치) */
  jump?: number;
}

export interface Obj {
  index: number;
  sub: boolean;
  locals: number;
  start: number;
  /** SUBCALL 파라미터 꼴 */
  params: number[];
  /** 글 파라미터 길이(그 밖은 0) */
  sizes: number[];
  code: Ins[];
}

export interface Image {
  version: number;
  globals: number;
  objs: Obj[];
}

const BY_CODE = new Map<number, string>();
for (const [n, d] of Object.entries(OPS)) BY_CODE.set(d.code, n);

/** 파라미터 하나 읽기 */
export function readPar(b: Uint8Array, p: number): [Par, number] {
  const x = b[p];
  if (x === undefined) throw new Error(L(`${p}: 파라미터가 모자라요`, `${p}: missing parameter`));
  if (!(x & 0x80)) {
    if (!(x & 0x40)) {
      const v = x & 0x20 ? (x & 0x3f) - 64 : x & 0x3f;
      return [{ k: 'c', v, bytes: [x] }, p + 1];
    }
    return [{ k: 'var', g: !!(x & 0x20), i: x & 0x1f, h: false }, p + 1];
  }
  const size = x & 0x07;
  if (!(x & 0x40)) {
    if (size === 0 || size === 4) {
      let e = p + 1;
      while (b[e] !== 0) {
        if (e >= b.length) throw new Error(L(`${p}: 글이 끝나지 않아요`, `${p}: unterminated string`));
        e++;
      }
      return [{ k: 's', v: new TextDecoder().decode(b.subarray(p + 1, e)) }, e + 1];
    }
    const n = size === 1 ? 1 : size === 2 ? 2 : 4;
    const dv = new DataView(b.buffer, b.byteOffset + p + 1, n);
    const v = n === 1 ? dv.getInt8(0) : n === 2 ? dv.getInt16(0, true) : dv.getInt32(0, true);
    return [{ k: 'c', v, bytes: [...b.subarray(p + 1, p + 1 + n)] }, p + 1 + n];
  }
  const n = size === 1 ? 1 : size === 2 ? 2 : 4;
  const dv = new DataView(b.buffer, b.byteOffset + p + 1, n);
  const i = n === 1 ? dv.getUint8(0) : n === 2 ? dv.getUint16(0, true) : dv.getUint32(0, true);
  return [{ k: 'var', g: !!(x & 0x20), i, h: !!(x & 0x10) }, p + 1 + n];
}

function constOf(p: Par): number {
  if (p.k !== 'c') throw new Error(L('상수가 아니에요', 'Not a constant'));
  return p.v;
}

/** 명령 하나 읽기 */
export function readIns(b: Uint8Array, at: number): [Ins, number] {
  const code = b[at];
  let name = BY_CODE.get(code);
  if (!name) throw new Error(L(`${at}: 모르는 명령 0x${code.toString(16)}`, `${at}: unknown opcode 0x${code.toString(16)}`));
  let pars = OPS[name].pars;
  let p = at + 1;
  const out: Par[] = [];
  const st = pars.find((x) => x.startsWith('S:'));
  if (st) {
    const before = pars.slice(0, pars.indexOf('S') - 1);
    for (const _ of before) {
      const [v, q] = readPar(b, p);
      out.push(v);
      p = q;
    }
    const [sp, q] = readPar(b, p);
    p = q;
    const subNo = constOf(sp);
    const table = SUBS[st.slice(2)];
    const sub = Object.entries(table).find(([, d]) => d.code === subNo);
    if (!sub) throw new Error(L(`${at}: ${name} 모르는 서브코드 ${subNo}`, `${at}: ${name} unknown subcode ${subNo}`));
    name = `${name}.${sub[0]}`;
    pars = sub[1].pars;
  }
  for (let i = 0; i < pars.length; i++) {
    const k = pars[i];
    if (k === 'n') {
      const [c, q] = readPar(b, p);
      p = q;
      out.push(c);
      for (let j = 0; j < constOf(c); j++) {
        const [v, r] = readPar(b, p);
        out.push(v);
        p = r;
      }
      break;
    }
    if (k === 'V') {
      const cnt = constOf(out[out.length - 1]);
      for (let j = 0; j < cnt; j++) {
        const [v, r] = readPar(b, p);
        out.push(v);
        p = r;
      }
      break;
    }
    const [v, q] = readPar(b, p);
    out.push(v);
    p = q;
  }
  const ins: Ins = { at, name, pars: out };
  // 점프 — JR 류는 마지막 파라미터가 오프셋(명령 끝 기준)
  if (/^JR($|_)/.test(name)) ins.jump = p + constOf(out[out.length - 1]);
  return [ins, p];
}

/** .rbf 전체 풀기 + 검사 */
export function disasm(img: Uint8Array): Image {
  const dv = new DataView(img.buffer, img.byteOffset, img.byteLength);
  if (String.fromCharCode(...img.subarray(0, 4)) !== 'LEGO') throw new Error(L('LEGO 머리가 없어요', 'Missing LEGO header'));
  if (dv.getUint32(4, true) !== img.length) throw new Error(L('이미지 크기가 맞지 않아요', 'Image size does not match'));
  const n = dv.getUint16(10, true);
  const objs: Obj[] = [];
  for (let i = 0; i < n; i++) {
    const h = 16 + i * 12;
    objs.push({
      index: i + 1,
      start: dv.getUint32(h, true),
      sub: dv.getUint16(h + 6, true) === 1 && dv.getUint16(h + 4, true) === 0,
      locals: dv.getUint32(h + 8, true),
      params: [],
      sizes: [],
      code: [],
    });
  }
  for (let i = 0; i < n; i++) {
    const o = objs[i];
    const end = i + 1 < n ? objs[i + 1].start : img.length;
    let p = o.start;
    if (o.sub) {
      const cnt = img[p++];
      for (let j = 0; j < cnt; j++) {
        const t = img[p++];
        o.params.push(t);
        o.sizes.push((t & 0x0f) === 4 ? img[p++] : 0);
      }
    }
    while (p < end) {
      const [ins, q] = readIns(img, p);
      o.code.push(ins);
      p = q;
    }
    if (p !== end) throw new Error(L(`오브젝트 ${o.index}: 끝을 넘어 읽었어요`, `Object ${o.index}: read past the end`));
    const last = o.code[o.code.length - 1];
    if (last?.name !== 'OBJECT_END') throw new Error(L(`오브젝트 ${o.index}: OBJECT_END 로 끝나지 않아요`, `Object ${o.index}: does not end with OBJECT_END`));
    const starts = new Set(o.code.map((x) => x.at));
    for (const x of o.code) {
      if (x.jump !== undefined && !starts.has(x.jump) && x.jump !== end) throw new Error(L(`오브젝트 ${o.index}: ${x.at} 의 점프가 명령 중간(${x.jump})으로 가요`, `Object ${o.index}: jump at ${x.at} lands mid-instruction (${x.jump})`));
    }
  }
  return { version: dv.getUint16(8, true), globals: dv.getUint32(12, true), objs };
}

export function parText(p: Par): string {
  if (p.k === 'c') return String(p.v);
  if (p.k === 's') return JSON.stringify(p.v);
  return `${p.h ? '@' : ''}${p.g ? 'G' : 'L'}${p.i}`;
}

export function listing(img: Image): string {
  const out: string[] = [];
  for (const o of img.objs) {
    out.push(`; ${o.sub ? 'SUBCALL' : 'VMTHREAD'} ${o.index} locals=${o.locals}${o.sub ? ' params=' + o.params.map((x) => x.toString(16)).join(',') : ''}`);
    for (const x of o.code) out.push(`${String(x.at).padStart(5)}  ${x.name} ${x.pars.map(parText).join(', ')}${x.jump !== undefined ? ' -> ' + x.jump : ''}`);
  }
  return out.join('\n');
}
