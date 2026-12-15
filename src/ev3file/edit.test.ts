// 4-2 시험 — 넣기 · 지우기 · 옮기기 · 와이어, 새 프로젝트
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { compileProgram } from '../compiler/compile';
import { disasm } from '../compiler/disasm';
import { Vm } from '../compiler/vm';
import { layoutProgram } from '../model/layout';
import type { BlockNode, LoopNode, Node, SwitchNode } from '../model/types';
import { connect, deleteNode, disconnect, elemEnd, insertAfter, insertAt, lastInChain, moveNode, outputsFor, typesFit } from './edit';
import { walkBlocks } from './program';
import { buildProject, readProject, type Ev3Project, type ProgramEntry } from './project';
import { packBytes } from './save';
import { addProgram, newProject } from './template';

function check(proj: Ev3Project, e: ProgramEntry) {
  // 다시 읽어도 같고, 그림의 와이어 끝이 모두 찾아지고, 컴파일 · 실행이 됨
  const again = buildProject(proj.files, proj.fileName).programs.find((x) => x.file === e.file)!;
  expect(again.error).toBeUndefined();
  const L = layoutProgram(again.program!);
  for (const w of L.wires) expect(w.unresolved, w.id).toBe(0);
  const r = compileProgram(proj, e.file);
  expect(r.errors.map((x) => x.text)).toEqual([]);
  expect(() => disasm(r.rbf!)).not.toThrow();
  const vm = new Vm(r.rbf!);
  vm.sensor = () => 1;
  vm.run(5000, 2000);
  return r;
}

function byTarget(e: ProgramEntry, vix: string): BlockNode {
  for (const b of walkBlocks(e.program!.root)) if (b.target === vix) return b;
  throw new Error('없음 ' + vix);
}

describe('XML 요소 범위', () => {
  it('끝 찾기', () => {
    const x = '<a><b/><c x=">"><d></d></c></a>';
    expect(x.slice(0, elemEnd(x, 0))).toBe(x);
    expect(x.slice(7, elemEnd(x, 7))).toBe('<c x=">"><d></d></c>');
    expect(x.slice(3, elemEnd(x, 3))).toBe('<b/>');
  });
});

describe('새 프로젝트에서 고치기', () => {
  it('넣기 · 루프 · 스위치 · 와이어 · 옮기기 · 지우기', async () => {
    const proj = newProject('시험');
    const e = proj.programs[0];
    check(proj, e);

    // 시작 뒤에 조향 주행, 그 뒤에 루프(무한)
    insertAfter(proj, e, lastInChain(e.program!)!, { kind: 'block', vix: 'MoveUnlimited.vix' });
    check(proj, e);
    insertAfter(proj, e, lastInChain(e.program!)!, { kind: 'loop', vix: 'StopAfterNumberIterations.vix' });
    check(proj, e);
    const loop = e.program!.root.nodes.find((n) => n.kind === 'loop') as LoopNode;
    expect(loop).toBeTruthy();

    // 루프 안 맨 앞에 자이로, 그 뒤에 터치 스위치
    insertAt(proj, e, { loopStart: loop }, { kind: 'block', vix: 'GyroDegrees.vix' });
    check(proj, e);
    const loop2 = e.program!.root.nodes.find((n) => n.kind === 'loop') as LoopNode;
    const gyro = loop2.body.nodes.find((n) => n.kind === 'block' && n.target === 'GyroDegrees.vix')!;
    insertAfter(proj, e, gyro, { kind: 'switch', vix: 'TouchCompare.vix' });
    check(proj, e);
    let lp = e.program!.root.nodes.find((n) => n.kind === 'loop') as LoopNode;
    const sw = lp.body.nodes.find((n) => n.kind === 'switch') as SwitchNode;
    expect(sw.cases.map((c) => c.pattern)).toEqual(['True', 'False']);
    // 스위치 참 칸에 소리, 거짓 칸에 대기
    insertAt(proj, e, { caseStart: sw, caseId: sw.cases[0].id }, { kind: 'block', vix: 'PlayTone.vix' });
    lp = e.program!.root.nodes.find((n) => n.kind === 'loop') as LoopNode;
    const sw2 = lp.body.nodes.find((n) => n.kind === 'switch') as SwitchNode;
    insertAt(proj, e, { caseStart: sw2, caseId: sw2.cases[1].id }, { kind: 'wait', vix: 'TimeCompare.vix' });
    const r = check(proj, e);
    expect(r.rbf!.length).toBeGreaterThan(100);

    // 루프 안에 더하기 블록 → 자이로 각도를 a 에 잇기
    lp = e.program!.root.nodes.find((n) => n.kind === 'loop') as LoopNode;
    const g2 = lp.body.nodes.find((n) => n.kind === 'block' && n.target === 'GyroDegrees.vix')!;
    insertAfter(proj, e, g2, { kind: 'block', vix: 'Arithmetic_Add.vix' });
    const add = byTarget(e, 'Arithmetic_Add.vix');
    const x = add.terms.find((t) => t.id === 'X')!;
    const outs = outputsFor(e.program!, add, x);
    const ang = outs.find((o) => o.node.target === 'GyroDegrees.vix')!;
    expect(ang).toBeTruthy();
    connect(proj, e, ang.node, ang.term, add, x);
    check(proj, e);
    expect(byTarget(e, 'Arithmetic_Add.vix').terms.find((t) => t.id === 'X')!.wire).toBeTruthy();
    // 반복 횟수도 Y 에 (가지 와이어 아닌 새 와이어)
    const add2 = byTarget(e, 'Arithmetic_Add.vix');
    const y = add2.terms.find((t) => t.id === 'Y')!;
    const idx = outputsFor(e.program!, add2, y).find((o) => o.node.target === 'LoopIndex.vix')!;
    connect(proj, e, idx.node, idx.term, add2, y);
    check(proj, e);
    // 같은 자이로 출력을 Y 에도 → 가지
    const add3 = byTarget(e, 'Arithmetic_Add.vix');
    const y3 = add3.terms.find((t) => t.id === 'Y')!;
    const g3 = outputsFor(e.program!, add3, y3).find((o) => o.node.target === 'GyroDegrees.vix')!;
    connect(proj, e, g3.node, g3.term, add3, y3);
    check(proj, e);
    const add4 = byTarget(e, 'Arithmetic_Add.vix');
    disconnect(proj, e, add4, add4.terms.find((t) => t.id === 'X')!);
    check(proj, e);

    // 옮기기
    const mv = byTarget(e, 'MoveUnlimited.vix');
    moveNode(proj, e, mv, 10, 120);
    expect(byTarget(e, 'MoveUnlimited.vix').rect.y).toBe(mv.rect.y + 120);
    check(proj, e);

    // 지우기 — 자이로(출력 와이어가 있는 블록), 스위치, 루프
    deleteNode(proj, e, byTarget(e, 'GyroDegrees.vix'));
    check(proj, e);
    lp = e.program!.root.nodes.find((n) => n.kind === 'loop') as LoopNode;
    deleteNode(proj, e, lp.body.nodes.find((n) => n.kind === 'switch')!);
    check(proj, e);
    deleteNode(proj, e, e.program!.root.nodes.find((n) => n.kind === 'loop')!);
    check(proj, e);
    deleteNode(proj, e, byTarget(e, 'MoveUnlimited.vix'));
    check(proj, e);
    expect(e.program!.root.nodes.filter((n) => n.kind === 'block').length).toBe(1);

    // 저장 → 다시 열기
    const re = await readProject(await packBytes(proj), '시험.ev3');
    expect(re.programs.map((p) => p.file)).toEqual(['Program.ev3p']);
    expect(re.title).toBe('시험');
  });

  it('새 프로그램 넣기 — 프로젝트 목록에도', () => {
    const proj = newProject();
    const e = addProgram(proj, 'Line Follow');
    expect(proj.programs.map((p) => p.name)).toEqual(['Program', 'Line Follow']);
    expect(new TextDecoder().decode(proj.files.get('Project.lvprojx')!)).toContain('StoragePath="Line Follow.ev3p"');
    check(proj, e);
    expect(() => addProgram(proj, 'Line Follow')).toThrow();
    expect(() => addProgram(proj, '라인 따라가기')).toThrow('영어');
  });
});

const DIR = process.env.EV3_FIXTURES;
function* walk(d: string): Generator<string> {
  for (const f of readdirSync(d).sort()) {
    const p = join(d, f);
    if (statSync(p).isDirectory()) yield* walk(p);
    else if (/\.ev3$/i.test(f)) yield p;
  }
}

describe.skipIf(!DIR)('EV3_FIXTURES — 목표 프로젝트에서 블록 하나씩 지우고 넣기', () => {
  it('지우거나 넣어도 다시 읽히고 와이어 끝이 모두 찾아짐', async () => {
    const want = ['charging.ev3', '4wheels.ev3', 'linetracing.ev3', 'PID.ev3', 'gyro.ev3', 'rescue maze.ev3'];
    let n = 0;
    for (const f of walk(DIR!)) {
      const name = f.split('/').pop()!;
      if (!want.includes(name)) continue;
      const base = await readProject(readFileSync(f), name);
      for (const e0 of base.programs) {
        if (!e0.program) continue;
        const nodes = e0.program.root.nodes.filter((x): x is Node => x.kind === 'block' || x.kind === 'loop' || x.kind === 'switch');
        for (let i = 0; i < nodes.length; i++) {
          // 매번 새로 읽은 프로젝트에서 i 번째를 지움
          const p = await readProject(readFileSync(f), name);
          const e = p.programs.find((x) => x.file === e0.file)!;
          const list = e.program!.root.nodes.filter((x) => x.kind === 'block' || x.kind === 'loop' || x.kind === 'switch');
          const target = list[i];
          if (target.kind === 'block' && target.tag === 'StartBlock') continue;
          if (target.kind === 'block' && target.tag === 'ConfigurableMegaAccessor') continue;
          deleteNode(p, e, target);
          const again = buildProject(p.files, name).programs.find((x) => x.file === e.file)!;
          expect(again.error, `${name} ${e.file} -${target.id}`).toBeUndefined();
          for (const w of layoutProgram(again.program!).wires) expect(w.unresolved, `${name} ${e.file} -${target.id} ${w.id}`).toBe(0);
          n++;
        }
        // 맨 끝에 블록 하나 넣기
        const p = await readProject(readFileSync(f), name);
        const e = p.programs.find((x) => x.file === e0.file)!;
        const last = lastInChain(e.program!);
        if (last) {
          insertAfter(p, e, last, { kind: 'block', vix: 'PlayTone.vix' });
          for (const w of layoutProgram(e.program!).wires) expect(w.unresolved).toBe(0);
          if (!e.myBlock) expect(compileProgram(p, e.file).errors).toEqual([]);
        }
      }
    }
    expect(n).toBeGreaterThan(50);
  }, 600_000);
});

describe('와이어 꼴 규칙(EV3 Lab)', () => {
  it('논리 → 숫자 · 글자, 숫자 → 글자, 글자 → 글자만', () => {
    expect(typesFit('Boolean', 'Single')).toBe(true);
    expect(typesFit('Boolean', 'String')).toBe(true);
    expect(typesFit('Single', 'String')).toBe(true);
    expect(typesFit('Single', 'Boolean')).toBe(false);
    expect(typesFit('String', 'Single')).toBe(false);
    expect(typesFit('String', 'Boolean')).toBe(false);
    expect(typesFit('Single[]', 'Single[]')).toBe(true);
    expect(typesFit('Single', 'Single[]')).toBe(false);
  });
});
