// 카메라 블록(Pixy2 · OpenMV) — 새 프로젝트에 넣어 컴파일 → 시험 VM
import { describe, expect, it } from 'vitest';
import { connect, insertAfter, lastInChain, type NewThing } from '../ev3file/edit';
import { walkBlocks } from '../ev3file/program';
import type { Ev3Project, ProgramEntry } from '../ev3file/project';
import { setParam } from '../ev3file/save';
import { newProject } from '../ev3file/template';
import type { BlockNode } from '../model/types';
import { compileProgram } from './compile';
import { Vm } from './vm';

function build(steps: [NewThing, Record<string, string>?][]): { proj: Ev3Project; e: ProgramEntry; ids: string[] } {
  const proj = newProject('시험');
  const e = proj.programs[0];
  const ids: string[] = [];
  for (const [thing, vals] of steps) {
    const id = insertAfter(proj, e, lastInChain(e.program!)!, thing);
    ids.push(id);
    for (const [k, v] of Object.entries(vals ?? {})) {
      const b = condOf(e, id);
      const t = b.terms.find((x) => x.id === k);
      if (!t) throw new Error(`${b.target} 에 ${k} 없음`);
      setParam(proj, e, t, v);
    }
  }
  return { proj, e, ids };
}
/** 스위치 · 반복이면 조건 블록 */
function condOf(e: ProgramEntry, id: string): BlockNode {
  const n = e.program!.root.nodes.find((x) => x.id === id);
  if (n?.kind === 'switch') return blk(e, n.pairedId!);
  if (n?.kind === 'loop') return n.stop!;
  return blk(e, id);
}
function blk(e: ProgramEntry, id: string): BlockNode {
  for (const b of walkBlocks(e.program!.root)) if (b.id === id) return b;
  throw new Error('없음 ' + id);
}
function wire(proj: Ev3Project, e: ProgramEntry, from: string, out: string, to: string, inp: string) {
  const a = blk(e, from);
  const b = blk(e, to);
  connect(proj, e, a, a.terms.find((t) => t.id === out)!, b, b.terms.find((t) => t.id === inp)!);
}
function vmOf(proj: Ev3Project, e: ProgramEntry): Vm {
  const r = compileProgram(proj, e.file);
  expect(r.errors.map((x) => x.text)).toEqual([]);
  return new Vm(r.rbf!);
}

describe('카메라 블록', () => {
  it('Pixy2 서명 → 화면 글 · 가장 큰 물체 · 조명 · 서명이 보일 때까지 대기', () => {
    const { proj, e, ids } = build([
      [{ kind: 'wait', vix: 'Pixy2SignatureCompare.vix' }, { Signature: '3' }],
      [{ kind: 'block', vix: 'Pixy2Signature.vix' }, { Signature: '2' }],
      [{ kind: 'block', vix: 'DisplayString.vix' }, { 'Clear Screen': 'False' }],
      [{ kind: 'block', vix: 'Pixy2Largest.vix' }],
      [{ kind: 'block', vix: 'DisplayString.vix' }, { 'Clear Screen': 'False', Y: '20' }],
      [{ kind: 'block', vix: 'Pixy2Lamp.vix' }, { Lamp: 'True' }],
    ]);
    wire(proj, e, ids[1], 'X', ids[2], 'Text');
    wire(proj, e, ids[3], 'Signature', ids[4], 'Text');
    const v = vmOf(proj, e);
    const asked: number[][] = [];
    let tries = 0;
    v.iic = (port, wr, n) => {
      asked.push([port, ...wr, n]);
      if (wr[1] === 0x53) return [tries++ < 2 ? 0 : 1, 9, 9, 9, 9];
      if (wr[1] === 0x52) return [1, 200, 10, 20, 30];
      if (wr[1] === 0x50) return [3, 1, 5, 6, 7, 8];
      return [1];
    };
    v.run(3e6);
    expect(v.threads.every((t) => t.done)).toBe(true);
    expect(v.hw.filter((x) => x.name === 'UI_DRAW.TEXT').map((x) => String(x.args[3]))).toEqual(['200', '259']);
    expect(asked.filter((a) => a[2] === 0x53).length).toBe(3);
    expect(asked.slice(-1)[0]).toEqual([0, 1, 0x62, 1, 1]);
  });
  it('OpenMV 색 물체 · 선 · 태그 비교', () => {
    const { proj, e, ids } = build([
      [{ kind: 'block', vix: 'OpenMVBlob.vix' }],
      [{ kind: 'block', vix: 'DisplayString.vix' }, { 'Clear Screen': 'False' }],
      [{ kind: 'wait', vix: 'OpenMVTagCompare.vix' }, { Number: '4' }],
      [{ kind: 'block', vix: 'OpenMVLine.vix' }],
      [{ kind: 'block', vix: 'DisplayString.vix' }, { 'Clear Screen': 'False', Y: '20' }],
    ]);
    wire(proj, e, ids[0], 'Width', ids[1], 'Text');
    wire(proj, e, ids[3], 'Offset', ids[4], 'Text');
    const v = vmOf(proj, e);
    let t = 0;
    v.sensor = (port, m) => {
      const [mode, k] = [m % 100, Math.floor(m / 100)];
      if (port !== 1) return 0;
      if (mode === 0) return [1, 50, 60, 33.2, 40][k];
      if (mode === 2) return k === 0 ? (t++ < 3 ? -1 : 4) : 0;
      return [1, 10, -42][k];
    };
    v.run(3e6);
    expect(v.threads.every((x) => x.done)).toBe(true);
    expect(v.hw.filter((x) => x.name === 'UI_DRAW.TEXT').map((x) => String(x.args[3]))).toEqual(['33', '-42']);
  });
  it('잘못 쓴 컬러 코드 · 서명 번호', () => {
    const { proj, e } = build([[{ kind: 'block', vix: 'Pixy2ColorCode.vix' }, { Code: '19' }], [{ kind: 'block', vix: 'Pixy2Signature.vix' }, { Signature: '9' }]]);
    const r = compileProgram(proj, e.file);
    expect(r.errors.map((x) => x.text).join(' ')).toContain('1 ~ 7');
  });
});

describe('카메라 블록 → 파이썬', () => {
  it('바꾼 파이썬이 컴파일되고 같은 화면 글', async () => {
    const { ev3ToPython } = await import('../python/from-ev3');
    const { compilePython } = await import('../python/compile');
    const { proj, e, ids } = build([
      [{ kind: 'wait', vix: 'Pixy2SignatureCompare.vix' }, { Signature: '3' }],
      [{ kind: 'block', vix: 'Pixy2Signature.vix' }, { Signature: '2' }],
      [{ kind: 'block', vix: 'DisplayString.vix' }, { 'Clear Screen': 'False' }],
      [{ kind: 'block', vix: 'OpenMVLine.vix' }],
      [{ kind: 'block', vix: 'DisplayString.vix' }, { 'Clear Screen': 'False', Y: '20' }],
      [{ kind: 'block', vix: 'Pixy2Lamp.vix' }, { Lamp: 'True' }],
    ]);
    wire(proj, e, ids[1], 'X', ids[2], 'Text');
    wire(proj, e, ids[3], 'Offset', ids[4], 'Text');
    const r = ev3ToPython(proj, e.file);
    expect(r.todo).toBe(0);
    expect(r.src).toContain('from pybricks.iodevices import');
    expect(r.src).toContain('.signature(2)');
    const py = compilePython(r.src);
    expect(py.errors).toEqual([]);
    const v = new Vm(py.rbf!);
    v.iic = (_p, wr) => (wr[1] === 0x53 ? [1, 0, 0, 0, 0] : wr[1] === 0x52 ? [1, 200, 10, 20, 30] : [1]);
    v.sensor = (port, m) => (port === 1 ? [1, 10, -42][Math.floor(m / 100)] : 0);
    v.run(3e6);
    expect(v.hw.filter((x) => x.name === 'UI_DRAW.TEXT').map((x) => String(x.args[3]))).toEqual(['200', '-42']);
  });
});
