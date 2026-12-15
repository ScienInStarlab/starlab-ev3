// 마이 블록 만들기 — 고른 블록을 새 마이 블록으로 묶음(EV3 Lab 마이 블록 빌더처럼)
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { compileProgram } from '../compiler/compile';
import { layoutProgram } from '../model/layout';
import type { BlockNode, LoopNode, Node } from '../model/types';
import { connect, insertAfter, insertAt, lastInChain } from './edit';
import { addMyBlockParam, makeMyBlock, moveMyBlockParam, planMyBlock, removeMyBlockParam } from './myblock';
import { buildProject, readProject, type Ev3Project, type ProgramEntry } from './project';
import { packBytes, setParam } from './save';
import { Vm } from '../compiler/vm';
import { newProject } from './template';

const DIR = process.env.EV3_FIXTURES;

function check(proj: Ev3Project, file: string) {
  const again = buildProject(proj.files, proj.fileName).programs.find((x) => x.file === file)!;
  expect(again.error).toBeUndefined();
  const lay = layoutProgram(again.program!);
  for (const w of lay.wires) expect(w.unresolved, w.id).toBe(0);
  const r = compileProgram(proj, file);
  expect(r.errors.map((x) => x.text)).toEqual([]);
  expect(r.rbf).toBeTruthy();
}

const nodes = (e: ProgramEntry) => e.program!.root.nodes;
const blk = (e: ProgramEntry, id: string) => nodes(e).find((n) => n.id === id) as BlockNode;
const term = (b: BlockNode, id: string) => b.terms.find((t) => t.id === id)!;

/** 시작 → 변수 읽기(a) → 더하기(b) → 변수 쓰기(c) → 기다리기(d), a→b.X, b.Result→c.valueIn */
function sample() {
  const proj = newProject();
  const e = proj.programs[0];
  const a = insertAfter(proj, e, lastInChain(e.program!)!, { kind: 'block', vix: 'X3.Lib:GlobalGetSingle', values: { name: 'Speed' } });
  const b = insertAfter(proj, e, blk(e, a), { kind: 'block', vix: 'Arithmetic_Add.vix' });
  const c = insertAfter(proj, e, blk(e, b), { kind: 'block', vix: 'X3.Lib:GlobalSetSingle', values: { name: 'Speed' } });
  const d = insertAfter(proj, e, blk(e, c), { kind: 'block', vix: 'X3.Lib:GlobalGetSingle', values: { name: 'Speed' } });
  connect(proj, e, blk(e, a), term(blk(e, a), 'valueOut'), blk(e, b), term(blk(e, b), 'X'));
  connect(proj, e, blk(e, b), term(blk(e, b), 'Result'), blk(e, c), term(blk(e, c), 'valueIn'));
  check(proj, e.file);
  return { proj, e, a, b, c, d };
}

const mbCalls = (e: ProgramEntry, file: string) => nodes(e).filter((n) => n.kind === 'block' && n.target === file) as BlockNode[];

describe('마이 블록 만들기', () => {
  it('가운데 블록 하나 — 들어오는 와이어 = 입력 칸, 나가는 와이어 = 출력 칸', async () => {
    const { proj, e, b } = sample();
    const plan = planMyBlock(e, [blk(e, b)]);
    expect(plan.params.map((q) => [q.name, q.dir, q.type])).toEqual([['X', 'in', 'Single'], ['Result', 'out', 'Single']]);
    const file = makeMyBlock(proj, e, [blk(e, b)], 'AddOne', ['Input', 'Sum']);
    expect(file).toBe('AddOne.ev3p');
    const e2 = proj.programs.find((x) => x.file === e.file)!;
    const mb = proj.programs.find((x) => x.file === file)!;
    expect(mb.myBlock).toBe(true);
    // 원래 프로그램: 더하기 블록 대신 마이 블록, 와이어로 이어짐
    expect(nodes(e2).some((n) => n.id === b)).toBe(false);
    const call = mbCalls(e2, file);
    expect(call.length).toBe(1);
    expect(term(call[0], 'Input').wire).toBeTruthy();
    expect(term(call[0], 'Sum').wire).toBeTruthy();
    expect(term(call[0], 'SequenceIn').wire).toBeTruthy();
    expect(term(call[0], 'SequenceOut').wire).toBeTruthy();
    // 마이 블록 안: 시작 → 더하기, 칸 블록(입력 · 출력)
    expect(nodes(mb).some((n) => n.kind === 'block' && n.id === b)).toBe(true);
    expect(nodes(mb).filter((n) => n.kind === 'block' && /MegaAccessor/.test(n.target)).length).toBe(2);
    check(proj, file);
    check(proj, e.file);
    // 저장했다 다시 열어도
    const re = await readProject(await packBytes(proj), proj.fileName);
    expect(re.programs.find((x) => x.file === file)?.myBlock).toBe(true);
    expect(new TextDecoder().decode(re.files.get('Project.lvprojx')!)).toContain('AddOne\\.ev3p\\.mbxml');
    expect(new TextDecoder().decode(re.files.get('AddOne.ev3p.mbxml')!)).toContain('Name="Sum" DisplayName="Sum" Direction="Output"');
    expect(compileProgram(re, e.file).errors).toEqual([]);
  });

  it('여러 블록 — 안에서만 쓰는 와이어는 안에, 출력 칸 없음', () => {
    const { proj, e, b, c } = sample();
    const plan = planMyBlock(e, [blk(e, c), blk(e, b)]);
    expect(plan.chain.map((n) => n.id)).toEqual([b, c]);
    expect(plan.params.map((q) => q.dir)).toEqual(['in']);
    const file = makeMyBlock(proj, e, [blk(e, b), blk(e, c)], 'AddSet');
    check(proj, file);
    check(proj, e.file);
    const e2 = proj.programs.find((x) => x.file === e.file)!;
    expect(nodes(e2).filter((n) => n.kind === 'block').length).toBe(4); // 시작 · 읽기 · 마이 블록 · 읽기
  });

  it('루프째 — 안의 블록도 함께', () => {
    const proj = newProject();
    const e = proj.programs[0];
    insertAfter(proj, e, lastInChain(e.program!)!, { kind: 'loop', vix: 'StopNever.vix' });
    const loop = nodes(e).find((n) => n.kind === 'loop') as LoopNode;
    insertAt(proj, e, { loopStart: loop }, { kind: 'block', vix: 'Arithmetic_Add.vix' });
    const l2 = nodes(e).find((n) => n.kind === 'loop') as LoopNode;
    const file = makeMyBlock(proj, e, [l2], 'Forever');
    check(proj, file);
    check(proj, e.file);
    const mb = proj.programs.find((x) => x.file === file)!;
    expect(nodes(mb).some((n) => n.kind === 'loop')).toBe(true);
  });

  it('가상 브릭에서 실행 — 마이 블록으로 묶기 전과 같은 값', () => {
    const proj = newProject();
    const e = proj.programs[0];
    const a = insertAfter(proj, e, lastInChain(e.program!)!, { kind: 'block', vix: 'Arithmetic_Add.vix' });
    const b = insertAfter(proj, e, blk(e, a), { kind: 'block', vix: 'Arithmetic_Multiply.vix' });
    const c = insertAfter(proj, e, blk(e, b), { kind: 'block', vix: 'SendMessageNumeric.vix' });
    const val = (id: string, t: string, v: string) => setParam(proj, e, term(blk(e, id), t), v);
    val(a, 'X', '2'); val(a, 'Y', '3'); val(b, 'Y', '10'); val(c, 'Message Title', 'r');
    connect(proj, e, blk(e, a), term(blk(e, a), 'Result'), blk(e, b), term(blk(e, b), 'X'));
    connect(proj, e, blk(e, b), term(blk(e, b), 'Result'), blk(e, c), term(blk(e, c), 'SentMessage'));
    const run = () => {
      const r = compileProgram(proj, e.file);
      expect(r.errors.map((x) => x.text)).toEqual([]);
      const vm = new Vm(r.rbf!);
      vm.run(20000);
      return vm.sent;
    };
    expect(run()).toEqual([{ brick: '', name: 'r', v: 50 }]);
    makeMyBlock(proj, e, [blk(e, b)], 'TimesTen');
    expect(run()).toEqual([{ brick: '', name: 'r', v: 50 }]);
  });

  it('칸 넣기 · 빼기 — 입력 · 출력 모두, 부르는 블록도 따라감', () => {
    const proj = newProject();
    const e = proj.programs[0];
    const a = insertAfter(proj, e, lastInChain(e.program!)!, { kind: 'block', vix: 'Arithmetic_Add.vix' });
    const b = insertAfter(proj, e, blk(e, a), { kind: 'block', vix: 'Arithmetic_Multiply.vix' });
    const c = insertAfter(proj, e, blk(e, b), { kind: 'block', vix: 'SendMessageNumeric.vix' });
    const c2 = insertAfter(proj, e, blk(e, c), { kind: 'block', vix: 'SendMessageNumeric.vix' });
    const val = (en: ProgramEntry, id: string, t: string, v: string) => setParam(proj, en, term(blk(en, id), t), v);
    val(e, a, 'X', '2'); val(e, a, 'Y', '3'); val(e, b, 'Y', '10'); val(e, c, 'Message Title', 'r'); val(e, c2, 'Message Title', 'r2');
    connect(proj, e, blk(e, a), term(blk(e, a), 'Result'), blk(e, b), term(blk(e, b), 'X'));
    connect(proj, e, blk(e, b), term(blk(e, b), 'Result'), blk(e, c), term(blk(e, c), 'SentMessage'));
    const run = () => {
      const r = compileProgram(proj, 'Program.ev3p');
      expect(r.errors.map((x) => x.text)).toEqual([]);
      const vm = new Vm(r.rbf!);
      vm.run(20000);
      return vm.sent.map((m) => m.v);
    };
    // 만들 때 입력 칸 K 를 더 넣음
    const file = makeMyBlock(proj, e, [blk(e, b)], 'Scale', undefined, [{ name: 'K', dir: 'in', type: 'Single' }]);
    const P = () => proj.programs.find((x) => x.file === 'Program.ev3p')!;
    const M = () => proj.programs.find((x) => x.file === file)!;
    const call = () => mbCalls(P(), file)[0];
    expect(call().terms.filter((t) => t.param).map((t) => t.canon)).toContain('K');
    check(proj, file);
    // 안에서 K → 곱하기 Y, 밖에서 K = 7 → 5 × 7
    const acc = () => nodes(M()).find((n) => n.kind === 'block' && n.accessor === 'Input' && n.terms.some((t) => t.canon === 'K')) as BlockNode;
    connect(proj, M(), acc(), term(acc(), 'K'), blk(M(), b), term(blk(M(), b), 'Y'));
    setParam(proj, P(), term(call(), 'K'), '7');
    expect(run()).toEqual([35, 0]);
    // 출력 칸 Out2 — 안에서 곱하기 결과를 내보내고 밖에서 두 번째 메시지로
    addMyBlockParam(proj, file, { name: 'Out2', dir: 'out', type: 'Single' });
    expect(() => addMyBlockParam(proj, file, { name: 'k', dir: 'out', type: 'Single' })).toThrow('이미');
    const oacc = () => nodes(M()).find((n) => n.kind === 'block' && n.accessor === 'Output' && n.terms.some((t) => t.canon === 'Out2')) as BlockNode;
    connect(proj, M(), blk(M(), b), term(blk(M(), b), 'Result'), oacc(), term(oacc(), 'Out2'));
    expect(term(call(), 'K').value).toBe('7');
    connect(proj, P(), call(), term(call(), 'Out2'), blk(P(), c2), term(blk(P(), c2), 'SentMessage'));
    expect(run()).toEqual([35, 35]);
    check(proj, file);
    // 순서 바꾸기 — K 를 X 앞으로, Out2 를 Result 앞으로: 값 · 와이어 그대로
    const order = () => call().terms.filter((t) => t.param && !t.canon.startsWith('Interrupts')).map((t) => t.canon);
    expect(order()).toEqual(['X', 'K', 'Result', 'Out2']);
    moveMyBlockParam(proj, file, 'K', -1);
    moveMyBlockParam(proj, file, 'Out2', -1);
    moveMyBlockParam(proj, file, 'K', -1); // 맨 앞이면 그대로
    expect(order()).toEqual(['K', 'X', 'Out2', 'Result']);
    expect(term(call(), 'K').value).toBe('7');
    const mbx = new TextDecoder().decode(proj.files.get(file + '.mbxml')!);
    expect(mbx.indexOf('Name="K"')).toBeLessThan(mbx.indexOf('Name="X"'));
    const ev = new TextDecoder().decode(proj.files.get(file)!);
    expect(ev).toMatch(/Name="K"[^>]*CallIndex="2"/);
    expect(ev).toMatch(/Name="X"[^>]*CallIndex="3"/);
    expect(ev).toMatch(/Name="Out2"[^>]*CallIndex="1"/);
    expect(run()).toEqual([35, 35]);
    check(proj, file);
    check(proj, 'Program.ev3p');
    // K 빼기 → 곱하기 Y 는 원래 값 10
    removeMyBlockParam(proj, file, 'K');
    expect(call().terms.some((t) => t.canon === 'K')).toBe(false);
    expect(new TextDecoder().decode(proj.files.get(file + '.mbxml')!)).not.toContain('Name="K"');
    check(proj, file);
    check(proj, 'Program.ev3p');
    expect(run()).toEqual([50, 50]);
  });

  it('묶을 수 없는 것', () => {
    const { proj, e, a, c } = sample();
    const start = nodes(e).find((n) => n.kind === 'block' && n.tag === 'StartBlock') as Node;
    expect(() => planMyBlock(e, [start])).toThrow('시작 블록');
    expect(() => planMyBlock(e, [blk(e, a), blk(e, c)])).toThrow('한 줄');
    expect(() => planMyBlock(e, [])).toThrow();
    expect(() => makeMyBlock(proj, e, [blk(e, c)], '한글이름')).toThrow('영어');
    expect(() => makeMyBlock(proj, e, [blk(e, c)], 'Program')).toThrow('같은 이름');
  });

  it.skipIf(!DIR)('실제 프로젝트 — 프로그램 앞쪽 블록 몇 개를 묶어도 컴파일 됨', async () => {
    const proj = await readProject(readFileSync(join(DIR!, '4wheels.ev3')), '4wheels.ev3');
    const e = proj.programs.find((x) => !x.myBlock && x.program && compileProgram(proj, x.file).errors.length === 0)!;
    const start = nodes(e).find((n) => n.kind === 'block' && n.tag === 'StartBlock')!;
    // 시작 뒤 첫 두 개(실행 순서)
    const p = e.program!;
    const seqNext = (n: Node): Node | undefined => {
      const so = (n as BlockNode).terms?.find((t) => t.id === 'SequenceOut');
      const w = so?.wire && p.root.wires.find((x) => x.id === so.wire);
      const ep = w && w.joints.filter((j) => j.t === 'N')[1] as { node: string } | undefined;
      return ep ? p.root.nodes.find((x) => x.id === ep.node || (x.kind === 'switch' && x.pairedId === ep.node)) : undefined;
    };
    const n1 = seqNext(start);
    const n2 = n1 && seqNext(n1);
    expect(n1 && n2).toBeTruthy();
    makeMyBlock(proj, e, [n1!, n2!], 'Grouped');
    check(proj, 'Grouped.ev3p');
    check(proj, e.file);
  });
});
