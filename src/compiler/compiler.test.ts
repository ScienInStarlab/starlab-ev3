// 컴파일러 시험 — 어셈블러 인코딩(펌웨어와 함께 나온 .rbf 바이트와 비교), 수식, 직접 만든 작은 프로그램을 시험 VM 으로 돌림.
// 실제 학생 · 대회 파일은 저장소에 넣지 않음 — EV3_FIXTURES 를 줄 때만 그 폴더로 시험.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { type Ev3Project, readProject } from '../ev3file/project';
import type { BlockNode, CaseDiagram, Diagram, LoopNode, Node, Program, SwitchNode, Term } from '../model/types';
import { Code, Frame, buildImage, lcBytes, lcfBytes } from './asm';
import { noteFreq } from './blocks';
import { type CompileResult, compileProgram } from './compile';
import { disasm } from './disasm';
import { evalExpr, parseExpr } from './expr';
import { Vm } from './vm';

describe('어셈블러', () => {
  it('정수 상수는 가장 짧은 꼴', () => {
    expect(lcBytes(5)).toEqual([5]);
    expect(lcBytes(-1)).toEqual([0x3f]);
    expect(lcBytes(100)).toEqual([0x81, 100]);
    expect(lcBytes(1000)).toEqual([0x82, 0xe8, 0x03]);
    expect(lcBytes(100000)).toEqual([0x83, 0xa0, 0x86, 0x01, 0x00]);
  });

  it('실수 상수 = IEEE 비트를 LC4 로 — Port View.rbf 의 MULF(LV12, 100.0, LV12) 와 같은 바이트', () => {
    expect(lcfBytes(100)).toEqual([0x83, 0x00, 0x00, 0xc8, 0x42]);
    const L = new Frame(false);
    for (let i = 0; i < 3; i++) L.alloc('w');
    const v = L.alloc('f');
    expect(v.off).toBe(12);
    const c = new Code();
    c.op('MULF', v, 100, v);
    expect(c.finish()).toEqual([0x1b, 0x4c, 0x83, 0x00, 0x00, 0xc8, 0x42, 0x4c]);
  });

  it('점프 오프셋은 오프셋 파라미터 끝 기준', () => {
    const c = new Code();
    const top = c.label();
    c.mark(top);
    c.op('NOP');
    c.op('JR', { lab: top });
    // NOP(1) + JR(1) + LC2(3) → 끝 = 5, 목표 0 → −5
    expect(c.finish()).toEqual([0x01, 0x40, 0x82, 0xfb, 0xff]);
  });

  it('이미지 → 풀기가 같은 명령으로 돌아옴', () => {
    const c = new Code();
    c.op('UI_DRAW.TEXT', 1, 10, 20, { str: 'hi' });
    c.op('OBJECT_END');
    const img = disasm(buildImage([{ kind: 'thread', code: c, locals: 0 }], 0));
    expect(img.objs[0].code.map((x) => x.name)).toEqual(['UI_DRAW.TEXT', 'OBJECT_END']);
    expect(img.objs[0].code[0].pars.at(-1)).toEqual({ k: 's', v: 'hi' });
  });
});

describe('수식', () => {
  it('읽고 계산', () => {
    const v = { a: 3, b: 4, c: 10, d: 2 };
    expect(evalExpr(parseExpr('a+b*(c-d)'), v)).toBe(35);
    expect(evalExpr(parseExpr('sqrt(a^2+b^2)'), v)).toBe(5);
    expect(evalExpr(parseExpr('4-((-a)%4)'), v)).toBe(7);
    expect(evalExpr(parseExpr('round(-2.5)'), v)).toBe(-3);
    expect(evalExpr(parseExpr('-c'), v)).toBe(-10);
    expect(() => parseExpr('a+')).toThrow();
    expect(() => parseExpr('foo(a)')).toThrow();
  });
  it('음 이름 → 주파수', () => {
    expect(noteFreq('A4')).toBe(440);
    expect(noteFreq('C5')).toBe(523);
  });
});

// ── 작은 프로그램을 직접 만들기 ─────────────────────────────

let wid = 0;
const R = { x: 0, y: 0, w: 10, h: 10 };
function term(id: string, dir: 'in' | 'out', type: string, opt: { wire?: string; value?: string } = {}): Term {
  return { id, canon: id, dir, type, rect: R, hot: [0.5, 0.5], param: type !== 'seq', ...opt };
}
function blk(id: string, target: string, terms: Term[], extra: Partial<BlockNode> = {}): BlockNode {
  return { kind: 'block', id, target, tag: 'ConfigurableMethodCall', rect: R, terms, ...extra };
}
/** 시퀀스로 잇기 — 노드들의 SequenceOut → 다음 SequenceIn */
function chain(d: Diagram, ...ids: (BlockNode | LoopNode | SwitchNode | { id: string; terms: Term[] })[]): void {
  for (let i = 0; i + 1 < ids.length; i++) {
    const w = 'q' + ++wid;
    const a = ids[i];
    const b = ids[i + 1];
    const out = a.terms.find((t) => t.id === 'SequenceOut' || t.id === 'SequenceTerminal')!;
    const inn = b.terms.find((t) => t.id === 'SequenceIn')!;
    out.wire = w;
    inn.wire = w;
    d.wires.push({ id: w, joints: [{ t: 'N', node: a.id, term: out.id }, { t: 'N', node: b.id, term: inn.id }] });
  }
}
/** 데이터 와이어 — 끝점 여럿(출력 하나 → 입력 여럿) */
function wire(d: Diagram, ...ends: [BlockNode, string][]): void {
  const w = 'v' + ++wid;
  for (const [n, t] of ends) n.terms.find((x) => x.id === t)!.wire = w;
  d.wires.push({ id: w, joints: ends.map(([n, t]) => ({ t: 'N' as const, node: n.id, term: t })) });
}
const seq = () => [term('SequenceIn', 'in', 'seq'), term('SequenceOut', 'out', 'seq')];
const start = () => blk('s1', 'X3.Lib:StartBlockTest', [term('SequenceOut', 'out', 'seq')], { tag: 'StartBlock' });
const setVar = (id: string, name: string, value?: string) =>
  blk(id, 'X3.Lib:GlobalSetSingle', [term('name', 'in', 'String', { value: name }), term('valueIn', 'in', 'Single', { value }), ...seq()]);
const getVar = (id: string, name: string) => blk(id, 'X3.Lib:GlobalGetSingle', [term('name', 'in', 'String', { value: name }), term('valueOut', 'out', 'Single'), ...seq()]);

function project(progs: { name: string; root: Diagram; my?: boolean }[]): Ev3Project {
  return {
    fileName: 't.ev3',
    title: 't',
    files: new Map(),
    programs: progs.map((p) => ({ file: p.name + '.ev3p', name: p.name, myBlock: !!p.my, program: { file: p.name + '.ev3p', name: p.name, root: p.root } as Program })),
    variables: [],
    sounds: [],
    images: [],
    others: [],
  };
}

function run(r: CompileResult): { vm: Vm; v: (name: string) => number } {
  expect(r.errors).toEqual([]);
  const vm = new Vm(r.rbf!);
  vm.run();
  return { vm, v: (name) => vm.gf(r.vars!.find((x) => x.name === name)!.off) };
}

describe('컴파일 → 시험 VM', () => {
  it('고급 수식 → 변수', () => {
    const root: Diagram = { id: 'root', nodes: [], wires: [] };
    const s = start();
    const eq = blk('m', 'X3Placeholder_2A058539-ED76-4476-93FE-CCE8AA559C5A_MathEquation.vix', [
      term('X', 'in', 'Single', { value: '3' }),
      term('Y', 'in', 'Single', { value: '4' }),
      term('C', 'in', 'Single', { value: '0' }),
      term('D', 'in', 'Single', { value: '0' }),
      term('Equation', 'in', 'String', { value: 'sqrt(a^2+b^2)*10+round(-2.5)+7%4' }),
      term('Result', 'out', 'Single'),
      ...seq(),
    ]);
    const set = setVar('v', 'x');
    root.nodes.push(s, eq, set);
    chain(root, s, eq, set);
    wire(root, [eq, 'Result'], [set, 'valueIn']);
    const { v } = run(compileProgram(project([{ name: 'P', root }]), 'P.ev3p'));
    expect(v('x')).toBeCloseTo(50 - 3 + 3);
  });

  it('횟수 루프 + 반복 횟수 + 변수 더하기', () => {
    const root: Diagram = { id: 'root', nodes: [], wires: [] };
    const body: Diagram = { id: 'd0', nodes: [], wires: [] };
    const idx = blk('i', 'LoopIndex.vix', [term('Loop Index', 'out', 'Single'), term('SequenceOut', 'out', 'seq')]);
    const stop = blk('k', 'StopAfterNumberIterations.vix', [term('Iterations To Run', 'in', 'Int32', { value: '5' }), term('SequenceIn', 'in', 'seq')]);
    const g = getVar('g', 'sum');
    const add = blk('a', 'Arithmetic_Add.vix', [term('X', 'in', 'Single'), term('Y', 'in', 'Single'), term('Result', 'out', 'Single'), ...seq()]);
    const set = setVar('p', 'sum');
    body.nodes.push(g, add, set);
    chain(body, idx, g, add, set, stop);
    wire(body, [idx, 'Loop Index'], [add, 'X']);
    wire(body, [g, 'valueOut'], [add, 'Y']);
    wire(body, [add, 'Result'], [set, 'valueIn']);
    const loop: LoopNode = { kind: 'loop', id: 'L', tag: 'ConfigurableWhileLoop', rect: R, terms: seq(), interrupt: '01', index: idx, stop, tunnels: [], body };
    const s = start();
    const init = setVar('z', 'sum', '100');
    root.nodes.push(s, init, loop);
    chain(root, s, init, loop);
    const { v } = run(compileProgram(project([{ name: 'P', root }]), 'P.ev3p'));
    expect(v('sum')).toBe(110);
  });

  it('숫자 스위치 — 맞는 칸 · 기본 칸', () => {
    const make = (n: string): number => {
      const root: Diagram = { id: 'root', nodes: [], wires: [] };
      const cases: CaseDiagram[] = ['0', '1', '2'].map((p, i) => {
        const c: CaseDiagram = { id: 'D' + i, nodes: [], wires: [], rect: R, pattern: p };
        const o: Node = { kind: 'seq', id: 'Output', tag: 'SequenceNode', rect: R, terms: [term('SequenceTerminal', 'out', 'seq')] };
        const set = setVar('c' + i, 'y', String(10 * (i + 1)));
        c.nodes.push(o, set);
        chain(c, o, set);
        return c;
      });
      const sel = blk('sel', 'CaseSelector_Numeric.vix', [term('Number', 'in', 'Int32', { value: n }), term('SequenceIn', 'in', 'seq')], { paired: 'sw', tag: 'PairedConfigurableMethodCall' });
      const sw: SwitchNode = { kind: 'switch', id: 'sw', tag: 'CaseStructure', rect: R, terms: [term('SequenceOut', 'out', 'seq')], flat: false, dataType: 'Int32', defaultCase: 'D1', pairedId: 'sel', tunnels: [], cases };
      const s = start();
      root.nodes.push(s, sel, sw);
      chain(root, s, sel);
      const { v } = run(compileProgram(project([{ name: 'P', root }]), 'P.ev3p'));
      return v('y');
    };
    expect(make('2')).toBe(30);
    expect(make('0')).toBe(10);
    expect(make('7')).toBe(20); // 기본 칸
    expect(make('1.6')).toBe(30); // 반올림해 고름
  });

  it('내 블록 — 입력 · 출력 파라미터', () => {
    // 내 블록 Dbl: 입력 v → ×2 → 출력 r
    const mroot: Diagram = { id: 'root', nodes: [], wires: [] };
    const ms = start();
    const inp = blk('in', 'X3.Lib:ConfigurableMegaAccessor', [term('v', 'out', 'Single')], { accessor: 'Input' });
    const mul = blk('mu', 'Arithmetic_Multiply.vix', [term('X', 'in', 'Single'), term('Y', 'in', 'Single', { value: '2' }), term('Result', 'out', 'Single'), ...seq()]);
    const out = blk('out', 'X3.Lib:ConfigurableMegaAccessor', [term('r', 'in', 'Single')], { accessor: 'Output' });
    mroot.nodes.push(ms, inp, mul, out);
    chain(mroot, ms, mul);
    wire(mroot, [inp, 'v'], [mul, 'X']);
    wire(mroot, [mul, 'Result'], [out, 'r']);
    // 메인: Dbl(21) → z, Dbl(z) → w
    const root: Diagram = { id: 'root', nodes: [], wires: [] };
    const s = start();
    const call1 = blk('c1', 'Dbl.ev3p', [term('v', 'in', 'Single', { value: '21' }), term('r', 'out', 'Single'), ...seq()]);
    const set1 = setVar('s1x', 'z');
    const call2 = blk('c2', 'Dbl.ev3p', [term('v', 'in', 'Single'), term('r', 'out', 'Single'), ...seq()]);
    const set2 = setVar('s2x', 'w');
    root.nodes.push(s, call1, set1, call2, set2);
    chain(root, s, call1, set1, call2, set2);
    wire(root, [call1, 'r'], [set1, 'valueIn'], [call2, 'v']);
    wire(root, [call2, 'r'], [set2, 'valueIn']);
    const r = compileProgram(project([{ name: 'P', root }, { name: 'Dbl', root: mroot, my: true }]), 'P.ev3p');
    expect(r.myBlocks).toEqual(['Dbl']);
    const { v } = run(r);
    expect(v('z')).toBe(42);
    expect(v('w')).toBe(84);
  });

  it('병렬 시퀀스 → 스레드 둘, 둘 다 끝남', () => {
    const root: Diagram = { id: 'root', nodes: [], wires: [] };
    const s = start();
    const a = setVar('a', 'p', '1');
    const b = setVar('b', 'q', '2');
    root.nodes.push(s, a, b);
    // 시작 블록 출력 하나에 두 블록
    const w = 'fork';
    s.terms[0].wire = w;
    a.terms.find((t) => t.id === 'SequenceIn')!.wire = w;
    b.terms.find((t) => t.id === 'SequenceIn')!.wire = w;
    root.wires.push({ id: w, joints: [{ t: 'N', node: 's1', term: 'SequenceOut' }, { t: 'N', node: 'a', term: 'SequenceIn' }, { t: 'N', node: 'b', term: 'SequenceIn' }] });
    const r = compileProgram(project([{ name: 'P', root }]), 'P.ev3p');
    expect(disasm(r.rbf!).objs.length).toBe(2);
    const { v } = run(r);
    expect(v('p')).toBe(1);
    expect(v('q')).toBe(2);
  });

  it('모르는 블록은 한국어 오류 + 블록 Id', () => {
    const root: Diagram = { id: 'root', nodes: [], wires: [] };
    const s = start();
    const x = blk('x9', 'SomethingElse.vix', seq());
    root.nodes.push(s, x);
    chain(root, s, x);
    const r = compileProgram(project([{ name: 'P', root }]), 'P.ev3p');
    expect(r.rbf).toBeUndefined();
    expect(r.errors[0].node).toBe('x9');
    expect(r.errors[0].text).toMatch(/미지원/);
  });
});

// ── 실제 프로젝트(저장소 밖) ─────────────────────────────

const DIR = process.env.EV3_FIXTURES;
function* walk(d: string): Generator<string> {
  for (const f of readdirSync(d).sort()) {
    const p = join(d, f);
    if (statSync(p).isDirectory()) yield* walk(p);
    else if (/\.ev3$/i.test(f)) yield p;
  }
}

describe.skipIf(!DIR)('EV3_FIXTURES 컴파일', () => {
  it('완료 기준 프로젝트 6개는 모두 컴파일되고, 시험 VM 에서 오류 없이 돎', async () => {
    const want = ['charging.ev3', '4wheels.ev3', 'linetracing.ev3', 'PID.ev3', 'gyro.ev3', 'rescue maze.ev3'];
    const seen = new Set<string>();
    for (const f of walk(DIR!)) {
      const name = f.split('/').pop()!;
      if (!want.includes(name) || seen.has(name)) continue;
      seen.add(name);
      const proj = await readProject(readFileSync(f), name);
      for (const p of proj.programs) {
        if (p.myBlock) continue;
        const r = compileProgram(proj, p.file);
        expect(r.errors, `${name} ${p.file}`).toEqual([]);
        const vm = new Vm(r.rbf!);
        let t = 0;
        vm.sensor = () => 30 + 20 * Math.sin(++t / 7);
        vm.run(20000, 60000);
      }
    }
    expect([...seen].sort()).toEqual([...want].sort());
  }, 120_000);

  it('모든 컴파일 결과가 펌웨어 명령표대로 끝까지 읽힘', async () => {
    let n = 0;
    for (const f of walk(DIR!)) {
      const proj = await readProject(readFileSync(f), f);
      for (const p of proj.programs) {
        if (p.myBlock) continue;
        const r = compileProgram(proj, p.file);
        if (!r.rbf) continue;
        expect(() => disasm(r.rbf!), `${f} ${p.file}`).not.toThrow();
        n++;
      }
    }
    expect(n).toBeGreaterThan(0);
  }, 300_000);
});
