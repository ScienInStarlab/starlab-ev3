// 모드 바꾸기 — 같은 무리의 다른 모드로 바꿔도 다시 읽히고 · 와이어 끝이 찾아지고 · 컴파일됨
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { compileProgram } from '../compiler/compile';
import { layoutProgram } from '../model/layout';
import type { BlockNode, LoopNode, SwitchNode } from '../model/types';
import { changeMode, insertAfter, insertAt, lastInChain, modeChoices } from './edit';
import { walkBlocks } from './program';
import { buildProject, readProject, type Ev3Project, type ProgramEntry } from './project';
import { newProject } from './template';

const DIR = process.env.EV3_FIXTURES;

function ok(proj: Ev3Project, e: ProgramEntry, why: string) {
  const again = buildProject(proj.files, proj.fileName).programs.find((x) => x.file === e.file)!;
  expect(again.error, why).toBeUndefined();
  for (const w of layoutProgram(again.program!).wires) expect(w.unresolved, `${why} ${w.id}`).toBe(0);
}

function find(e: ProgramEntry, f: (b: BlockNode) => boolean): BlockNode {
  for (const b of walkBlocks(e.program!.root)) if (f(b)) return b;
  throw new Error('없음');
}

describe('모드 바꾸기', () => {
  it('조향 주행 · 대기 · 루프 끝 조건 · 스위치 조건', () => {
    const proj = newProject('시험');
    const e = proj.programs[0];
    insertAfter(proj, e, lastInChain(e.program!)!, { kind: 'block', vix: 'MoveUnlimited.vix' });
    insertAfter(proj, e, lastInChain(e.program!)!, { kind: 'wait', vix: 'TimeCompare.vix' });
    insertAfter(proj, e, lastInChain(e.program!)!, { kind: 'loop', vix: 'StopNever.vix' });
    const loop = e.program!.root.nodes.find((n) => n.kind === 'loop') as LoopNode;
    insertAt(proj, e, { loopStart: loop }, { kind: 'switch', vix: 'TouchCompare.vix' });
    ok(proj, e, '처음');

    // 조향: 계속 → 회전수만큼 (값 칸이 늘어 뒤가 밀림)
    const mv = find(e, (b) => b.target === 'MoveUnlimited.vix');
    const ch = modeChoices(e.program!, mv).map((d) => d.vix);
    expect(ch).toContain('MoveDistanceRotations.vix');
    const wait0 = find(e, (b) => b.tag === 'ConfigurableWaitFor');
    const x0 = wait0.rect.x;
    changeMode(proj, e, mv, 'MoveDistanceRotations.vix');
    ok(proj, e, '조향');
    const mv2 = find(e, (b) => b.target === 'MoveDistanceRotations.vix');
    expect(mv2.id).toBe(mv.id);
    expect(find(e, (b) => b.tag === 'ConfigurableWaitFor').rect.x).toBe(x0 + mv2.rect.w - mv.rect.w);
    // 포트 값은 이어받음
    expect(mv2.terms.find((t) => /Port/.test(t.id))?.value).toBe(mv.terms.find((t) => /Port/.test(t.id))?.value);

    // 대기: 시간 → 터치
    const w = find(e, (b) => b.tag === 'ConfigurableWaitFor');
    expect(modeChoices(e.program!, w).some((d) => d.vix === 'TouchCompare.vix')).toBe(true);
    changeMode(proj, e, w, 'TouchCompare.vix');
    ok(proj, e, '대기');

    // 루프 끝: 무한 → 횟수
    const lp = e.program!.root.nodes.find((n) => n.kind === 'loop') as LoopNode;
    const lw = lp.rect.w;
    const stopW = lp.stop!.rect.w;
    changeMode(proj, e, lp.stop!, 'StopAfterNumberIterations.vix');
    ok(proj, e, '루프');
    const lp2 = e.program!.root.nodes.find((n) => n.kind === 'loop') as LoopNode;
    expect(lp2.stop!.target).toBe('StopAfterNumberIterations.vix');
    expect(lp2.rect.w).toBe(lw + lp2.stop!.rect.w - stopW);

    // 스위치 조건: 터치 → 컬러 센서 비교(참/거짓끼리만)
    const sw = lp2.body.nodes.find((n) => n.kind === 'switch') as SwitchNode;
    const pb = lp2.body.nodes.find((n) => n.id === sw.pairedId) as BlockNode;
    const sc = modeChoices(e.program!, pb);
    expect(sc.length).toBeGreaterThan(5);
    const other = sc.find((d) => d.vix !== pb.target)!;
    changeMode(proj, e, pb, other.vix);
    ok(proj, e, '스위치');
    expect(compileProgram(proj, e.file).errors).toEqual([]);
  });

  it.skipIf(!DIR)('EV3_FIXTURES — 목표 프로젝트의 블록마다 다른 모드로 바꿔도 다시 읽힘', async () => {
    const { readdirSync, statSync } = await import('node:fs');
    const { join } = await import('node:path');
    const files: string[] = [];
    const walk = (d: string) => {
      for (const f of readdirSync(d)) {
        const p = join(d, f);
        if (statSync(p).isDirectory()) walk(p);
        else if (['linetracing.ev3', 'PID.ev3', 'gyro.ev3', 'rescue maze.ev3'].includes(f)) files.push(p);
      }
    };
    walk(DIR!);
    let n = 0;
    for (const f of files) {
      const name = f.split('/').pop()!;
      const base = await readProject(readFileSync(f), name);
      for (const e0 of base.programs) {
        if (!e0.program) continue;
        const ids = [...walkBlocks(e0.program.root)].map((b) => b.id);
        for (const id of ids) {
          const p = await readProject(readFileSync(f), name);
          const e = p.programs.find((x) => x.file === e0.file)!;
          const b = find(e, (x) => x.id === id);
          const other = modeChoices(e.program!, b).find((d) => d.vix !== b.target);
          if (!other) continue;
          changeMode(p, e, b, other.vix);
          ok(p, e, `${name} ${e.file} ${id} → ${other.vix}`);
          n++;
        }
      }
    }
    expect(n).toBeGreaterThan(30);
  }, 600_000);
});

describe.skipIf(!DIR)('내 블록 넣기', () => {
  it('linetracing: 내 블록을 팔레트로 넣으면 다시 읽히고 컴파일됨, 자기 자신은 안 됨', async () => {
    const { join } = await import('node:path');
    const { myBlockThing } = await import('./edit');
    const f = 'linetracing.ev3';
    const proj = await readProject(readFileSync(join(DIR!, 'WRO', f)), f);
    const e = proj.programs.find((x) => x.name === 'P1')!;
    const errs0 = compileProgram(proj, e.file).errors.length;
    const thing = myBlockThing(proj, 'Turn_Light.ev3p');
    insertAfter(proj, e, lastInChain(e.program!)!, thing);
    ok(proj, e, '내 블록 넣기');
    expect(compileProgram(proj, e.file).errors.length).toBe(errs0);
    const again = buildProject(proj.files, proj.fileName).programs.find((x) => x.file === e.file)!;
    expect([...walkBlocks(again.program!.root)].some((b) => b.target === 'Turn_Light.ev3p')).toBe(true);
    const lt = proj.programs.find((x) => x.name === 'LineTracing')!;
    expect(() => insertAfter(proj, lt, lastInChain(lt.program!)!, myBlockThing(proj, 'LineTracing.ev3p'))).toThrow(/자기 자신/);
  });
});
