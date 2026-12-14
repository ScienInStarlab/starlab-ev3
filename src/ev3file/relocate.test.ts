// 실행 순서 옮기기 — 같은 칸 앞뒤 · 루프 안팎, 다시 읽히고 와이어가 모두 이어지고 컴파일됨
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { compileProgram } from '../compiler/compile';
import { layoutProgram } from '../model/layout';
import type { Diagram, LoopNode, Node } from '../model/types';
import { snapPrev, cutWire, insertAt, newShape, insertAfter, lastInChain, moveNode, relocate, snapNext } from './edit';
import { buildProject, readProject, type Ev3Project, type ProgramEntry } from './project';
import { newProject } from './template';

const DIR = process.env.EV3_FIXTURES;

function ok(proj: Ev3Project, e: ProgramEntry, why: string) {
  const again = buildProject(proj.files, proj.fileName).programs.find((x) => x.file === e.file)!;
  expect(again.error, why).toBeUndefined();
  for (const w of layoutProgram(again.program!).wires) expect(w.unresolved, `${why} ${w.id}`).toBe(0);
}

/** 칸 안 블록 · 구조를 실행 순서(SequenceOut 와이어)대로 */
function order(d: Diagram): Node[] {
  const out: Node[] = [];
  const ep = (w: { joints: { t: string }[] }) => w.joints.filter((j) => j.t === 'N') as unknown as { node: string; term: string }[];
  const nextOf = (n: Node): Node | undefined => {
    const id = n.kind === 'switch' ? n.id : n.id;
    const w = d.wires.find((x) => ep(x)[0]?.node === id && /SequenceOut|SequenceTerminal/.test(ep(x)[0].term));
    const to = w && ep(w)[1];
    let m = to && d.nodes.find((x) => x.id === to.node);
    if (m && m.kind === 'block' && m.tag === 'PairedConfigurableMethodCall') m = d.nodes.find((x) => x.kind === 'switch' && x.pairedId === m!.id);
    return m;
  };
  let n = d.nodes.find((x) => (x.kind === 'block' && x.tag === 'StartBlock') || (x.kind === 'seq' && x.id === 'Input'));
  const seen = new Set<Node>();
  while (n && !seen.has(n)) {
    seen.add(n);
    if (n.kind !== 'seq') out.push(n);
    n = nextOf(n);
  }
  return out;
}
const tgt = (n: Node) => (n.kind === 'block' ? (n.tag === 'StartBlock' ? 'StartBlock.vix' : n.target) : n.kind);

describe('실행 순서 옮기기', () => {
  it('앞으로 · 뒤로 · 루프 안 · 루프 밖', () => {
    const proj = newProject('시험');
    const e = proj.programs[0];
    for (const vix of ['MoveUnlimited.vix', 'TimeCompare.vix', 'MediumMotorStop.vix']) {
      insertAfter(proj, e, lastInChain(e.program!)!, vix === 'TimeCompare.vix' ? { kind: 'wait', vix } : { kind: 'block', vix });
    }
    insertAfter(proj, e, lastInChain(e.program!)!, { kind: 'loop', vix: 'StopNever.vix' });
    ok(proj, e, '처음');
    const root = () => e.program!.root;
    const names = () => order(root()).map(tgt);
    expect(names()).toEqual(['StartBlock.vix', 'MoveUnlimited.vix', 'TimeCompare.vix', 'MediumMotorStop.vix', 'loop']);

    // 셋째를 시작 블록 바로 뒤로
    const stopM = root().nodes.find((n) => tgt(n) === 'MediumMotorStop.vix')!;
    const start = root().nodes.find((n) => tgt(n) === 'StartBlock.vix')!;
    expect(relocate(proj, e, stopM, { after: start })).toBe(true);
    ok(proj, e, '앞으로');
    expect(names()).toEqual(['StartBlock.vix', 'MediumMotorStop.vix', 'MoveUnlimited.vix', 'TimeCompare.vix', 'loop']);
    // 블록이 겹치지 않고 왼쪽에서 오른쪽으로
    const xs = order(root()).map((n) => n.rect.x);
    for (let i = 1; i < xs.length; i++) expect(xs[i], `x ${i}`).toBeGreaterThan(xs[i - 1]);

    // 첫 블록을 대기 뒤로 (자기 바로 뒤의 뒤)
    const mv = root().nodes.find((n) => tgt(n) === 'MoveUnlimited.vix')!;
    const wait = root().nodes.find((n) => tgt(n) === 'TimeCompare.vix')!;
    expect(relocate(proj, e, mv, { after: wait })).toBe(true);
    ok(proj, e, '뒤로');
    expect(names()).toEqual(['StartBlock.vix', 'MediumMotorStop.vix', 'TimeCompare.vix', 'MoveUnlimited.vix', 'loop']);

    // 같은 자리 = 바뀐 것 없음
    let w2 = root().nodes.find((n) => tgt(n) === 'TimeCompare.vix')!;
    let mv2 = root().nodes.find((n) => tgt(n) === 'MoveUnlimited.vix')!;
    expect(relocate(proj, e, mv2, { after: w2 })).toBe(false);
    // 떼어 놓았다가 다시 앞 블록에 붙이기
    moveNode(proj, e, mv2, 200, 80);
    mv2 = root().nodes.find((n) => tgt(n) === 'MoveUnlimited.vix')!;
    w2 = root().nodes.find((n) => tgt(n) === 'TimeCompare.vix')!;
    expect(mv2.rect.x).not.toBe(w2.rect.x + w2.rect.w);
    expect(relocate(proj, e, mv2, { after: w2 })).toBe(true);
    ok(proj, e, '다시 붙이기');
    w2 = root().nodes.find((n) => tgt(n) === 'TimeCompare.vix')!;
    mv2 = root().nodes.find((n) => tgt(n) === 'MoveUnlimited.vix')!;
    expect(mv2.rect.x).toBe(w2.rect.x + w2.rect.w);
    expect(mv2.rect.y).toBe(w2.rect.y);
    // 앞 블록 반원 두 번 누르기 = snapNext
    moveNode(proj, e, mv2, 150, -60);
    w2 = root().nodes.find((n) => tgt(n) === 'TimeCompare.vix')!;
    expect(snapNext(proj, e, w2)).toBe(true);
    ok(proj, e, '반원으로 붙이기');
    mv2 = root().nodes.find((n) => tgt(n) === 'MoveUnlimited.vix')!;
    expect(mv2.rect.x).toBe(w2.rect.x + w2.rect.w);
    expect(snapNext(proj, e, root().nodes.find((n) => tgt(n) === 'TimeCompare.vix')!)).toBe(true); // 이미 붙어 있으면 벌림
    expect(snapNext(proj, e, root().nodes.find((n) => tgt(n) === 'TimeCompare.vix')!)).toBe(true); // 다시 누르면 붙음
    mv2 = root().nodes.find((n) => tgt(n) === 'MoveUnlimited.vix')!;
    expect(mv2.rect.x).toBe(w2.rect.x + w2.rect.w);

    // 루프 안으로
    const lp = root().nodes.find((n) => n.kind === 'loop') as LoopNode;
    const lw = lp.rect.w;
    expect(relocate(proj, e, mv2, { loopStart: lp })).toBe(true);
    ok(proj, e, '루프 안');
    const lp2 = root().nodes.find((n) => n.kind === 'loop') as LoopNode;
    expect(names()).toEqual(['StartBlock.vix', 'MediumMotorStop.vix', 'TimeCompare.vix', 'loop']);
    expect(lp2.body.nodes.map(tgt)).toContain('MoveUnlimited.vix');
    expect(lp2.rect.w).toBeGreaterThan(lw);

    // 루프 밖, 루프 뒤로
    const inner = lp2.body.nodes.find((n) => tgt(n) === 'MoveUnlimited.vix')!;
    expect(relocate(proj, e, inner, { after: lp2 })).toBe(true);
    ok(proj, e, '루프 밖');
    expect(names()).toEqual(['StartBlock.vix', 'MediumMotorStop.vix', 'TimeCompare.vix', 'loop', 'MoveUnlimited.vix']);
    const lp3 = root().nodes.find((n) => n.kind === 'loop') as LoopNode;
    expect(lp3.rect.w).toBe(lw);

    // 루프를 통째로 앞으로
    expect(relocate(proj, e, lp3, { after: root().nodes.find((n) => tgt(n) === 'StartBlock.vix')! })).toBe(true);
    ok(proj, e, '루프 앞으로');
    expect(names()).toEqual(['StartBlock.vix', 'loop', 'MediumMotorStop.vix', 'TimeCompare.vix', 'MoveUnlimited.vix']);
    expect(compileProgram(proj, e.file).errors, '컴파일').toEqual([]);
  });

  it('앞이 빈 블록 앞에 붙이기 — 뒤 블록들은 그대로, 옮긴 것이 왼쪽에 붙음', () => {
    const proj = newProject('시험');
    const e = proj.programs[0];
    for (const vix of ['MoveUnlimited.vix', 'MediumMotorStop.vix', 'PlayTone.vix']) insertAfter(proj, e, lastInChain(e.program!)!, { kind: 'block', vix });
    const root = () => e.program!.root;
    const find = (v: string) => root().nodes.find((n) => tgt(n) === v)!;
    // 둘째 블록 앞 선을 끊고 뒤 두 블록을 멀리 떼어 둠
    const a = find('MoveUnlimited.vix');
    const w = root().wires.find((x) => (x.joints[0] as unknown as { node: string }).node === a.id)!;
    cutWire(proj, e, w.id);
    moveNode(proj, e, find('MediumMotorStop.vix'), 120, 200);
    moveNode(proj, e, find('PlayTone.vix'), 120, 200);
    ok(proj, e, '떼어 둠');
    const b0 = { ...find('MediumMotorStop.vix').rect };
    const c0 = { ...find('PlayTone.vix').rect };
    // 첫 블록을 끌어 떨어진 줄 맨 앞에
    expect(relocate(proj, e, find('MoveUnlimited.vix'), { before: find('MediumMotorStop.vix') })).toBe(true);
    ok(proj, e, '앞에 붙임');
    const b = find('MediumMotorStop.vix').rect, c = find('PlayTone.vix').rect, a2 = find('MoveUnlimited.vix').rect;
    expect(b).toEqual(b0);
    expect(c).toEqual(c0);
    expect(a2.x + a2.w).toBe(b.x);
    expect(a2.y).toBe(b.y);
    // A → B → C 로 이어짐, 시작 블록 뒤는 비었음
    const nextOf = (n: Node) => {
      const ww = root().wires.find((x) => (x.joints[0] as unknown as { node: string; term: string }).node === n.id && /SequenceOut/.test((x.joints[0] as unknown as { term: string }).term));
      const to = ww && (ww.joints[1] as unknown as { node: string });
      return to && root().nodes.find((x) => x.id === to.node);
    };
    expect(nextOf(find('MoveUnlimited.vix'))).toBe(find('MediumMotorStop.vix'));
    expect(nextOf(find('MediumMotorStop.vix'))).toBe(find('PlayTone.vix'));
    expect(nextOf(find('StartBlock.vix'))).toBeUndefined();
    // 다시 = 이미 붙어 있음
    expect(relocate(proj, e, find('MoveUnlimited.vix'), { before: find('MediumMotorStop.vix') })).toBe(false);
    // 시작 블록을 그 앞에
    expect(relocate(proj, e, find('MediumMotorStop.vix'), { after: find('StartBlock.vix') })).toBe(true);
    ok(proj, e, '시작 뒤로');
  });

  it('시작 블록 · 새 블록을 앞이 빈 블록 앞에 — 뒤 블록은 그대로', () => {
    const proj = newProject('시험');
    const e = proj.programs[0];
    for (const vix of ['MoveUnlimited.vix', 'MediumMotorStop.vix']) insertAfter(proj, e, lastInChain(e.program!)!, { kind: 'block', vix });
    const root = () => e.program!.root;
    const find = (v: string) => root().nodes.find((n) => tgt(n) === v)!;
    const w = root().wires.find((x) => (x.joints[0] as unknown as { node: string }).node === find('StartBlock.vix').id)!;
    cutWire(proj, e, w.id);
    moveNode(proj, e, find('MoveUnlimited.vix'), 100, 150);
    moveNode(proj, e, find('MediumMotorStop.vix'), 100, 150);
    const m0 = { ...find('MoveUnlimited.vix').rect };
    // 시작 블록은 뒤에 붙이기는 안 됨, 앞에 붙이기는 됨
    expect(() => relocate(proj, e, find('StartBlock.vix'), { after: find('MediumMotorStop.vix') })).toThrow();
    expect(relocate(proj, e, find('StartBlock.vix'), { before: find('MoveUnlimited.vix') })).toBe(true);
    ok(proj, e, '시작 블록 앞에');
    expect(find('MoveUnlimited.vix').rect).toEqual(m0);
    const st = find('StartBlock.vix').rect;
    expect(st.x + st.w).toBe(m0.x);
    expect(order(root()).map(tgt)).toEqual(['StartBlock.vix', 'MoveUnlimited.vix', 'MediumMotorStop.vix']);
    expect(compileProgram(proj, e.file).errors).toEqual([]);

    // 떨어진 블록 앞에 새 블록 넣기
    insertAfter(proj, e, lastInChain(e.program!)!, { kind: 'block', vix: 'PlayTone.vix' });
    const w2 = root().wires.find((x) => (x.joints[0] as unknown as { node: string }).node === find('MediumMotorStop.vix').id)!;
    cutWire(proj, e, w2.id);
    moveNode(proj, e, find('PlayTone.vix'), 50, 200);
    const t0 = { ...find('PlayTone.vix').rect };
    insertAt(proj, e, { before: find('PlayTone.vix') }, { kind: 'wait', vix: 'TimeCompare.vix' });
    ok(proj, e, '새 블록 앞에');
    expect(find('PlayTone.vix').rect).toEqual(t0);
    const wt = find('TimeCompare.vix').rect;
    expect(wt.x + wt.w).toBe(t0.x);
    expect(wt.y).toBe(t0.y);
    // 크기 알기
    expect(newShape({ kind: 'wait', vix: 'TimeCompare.vix' }).w).toBe(wt.w);
    const ls = newShape({ kind: 'loop', vix: 'StopNever.vix' });
    expect(ls.seq).toBe(93);
    insertAt(proj, e, { before: find('TimeCompare.vix') }, { kind: 'loop', vix: 'StopNever.vix' });
    insertAt(proj, e, { before: root().nodes.find((n) => n.kind === 'loop')! }, { kind: 'switch', vix: 'TouchCompare.vix' });
    ok(proj, e, '반복 · 스위치 앞에');
    expect(compileProgram(proj, e.file).errors).toEqual([]);
  });

  it('뒤 블록 점 두 번 누르기 — 뒤 블록은 그대로, 앞 블록들이 와서 붙음', () => {
    const proj = newProject('시험');
    const e = proj.programs[0];
    for (const vix of ['MoveUnlimited.vix', 'MediumMotorStop.vix']) insertAfter(proj, e, lastInChain(e.program!)!, { kind: 'block', vix });
    const root = () => e.program!.root;
    const find = (v: string) => root().nodes.find((n) => tgt(n) === v)!;
    moveNode(proj, e, find('MediumMotorStop.vix'), 160, 120);
    const b0 = { ...find('MediumMotorStop.vix').rect };
    expect(snapPrev(proj, e, find('MediumMotorStop.vix'))).toBe(true);
    ok(proj, e, '앞 블록들 붙임');
    const a = find('MoveUnlimited.vix').rect, st = find('StartBlock.vix').rect;
    expect(find('MediumMotorStop.vix').rect).toEqual(b0);
    expect(a.x + a.w).toBe(b0.x);
    expect(a.y).toBe(b0.y);
    expect(st.x + st.w).toBe(a.x);
    expect(snapPrev(proj, e, find('MediumMotorStop.vix'))).toBe(false);
    // 반복 안 맨 앞 블록 — 반복 횟수 블록 쪽으로 붙음
    insertAfter(proj, e, lastInChain(e.program!)!, { kind: 'loop', vix: 'StopNever.vix' });
    const lp = root().nodes.find((n) => n.kind === 'loop') as LoopNode;
    insertAt(proj, e, { loopStart: lp }, { kind: 'block', vix: 'PlayTone.vix' });
    const lp2 = root().nodes.find((n) => n.kind === 'loop') as LoopNode;
    const inner = lp2.body.nodes.find((n) => tgt(n) === 'PlayTone.vix')!;
    moveNode(proj, e, inner, 30, 40);
    const lp3 = root().nodes.find((n) => n.kind === 'loop') as LoopNode;
    expect(snapPrev(proj, e, lp3.body.nodes.find((n) => tgt(n) === 'PlayTone.vix')!)).toBe(true);
    ok(proj, e, '반복 안');
    expect(compileProgram(proj, e.file).errors).toEqual([]);
  });

  it('앞 블록 점 두 번 누르기 — 뒤 블록들이 줄째로 와서 붙음', () => {
    const proj = newProject('시험');
    const e = proj.programs[0];
    for (const vix of ['MoveUnlimited.vix', 'MediumMotorStop.vix', 'PlayTone.vix']) insertAfter(proj, e, lastInChain(e.program!)!, { kind: 'block', vix });
    const root = () => e.program!.root;
    const find = (v: string) => root().nodes.find((n) => tgt(n) === v)!;
    for (const v of ['MoveUnlimited.vix', 'MediumMotorStop.vix', 'PlayTone.vix']) moveNode(proj, e, find(v), 140, 90);
    const gap = find('PlayTone.vix').rect.x - find('MediumMotorStop.vix').rect.x;
    expect(snapNext(proj, e, find('StartBlock.vix'))).toBe(true);
    ok(proj, e, '뒤 블록들 붙임');
    const st = find('StartBlock.vix').rect, a = find('MoveUnlimited.vix').rect;
    expect(a.x).toBe(st.x + st.w);
    expect(a.y).toBe(st.y);
    expect(find('MediumMotorStop.vix').rect.x).toBe(a.x + a.w);
    expect(find('PlayTone.vix').rect.x - find('MediumMotorStop.vix').rect.x).toBe(gap);
    expect(snapNext(proj, e, find('StartBlock.vix'))).toBe(true); // 이미 붙어 있으면 벌림
  });

  it.skipIf(!DIR)('실제 프로젝트: 블록마다 맨 앞으로 옮겨도 다시 읽히고 컴파일됨', async () => {
    const files = readdirSync(DIR!).filter((f) => f.endsWith('.ev3')).slice(0, 4);
    let n = 0;
    for (const f of files) {
      const base = await readProject(readFileSync(join(DIR!, f)), f);
      for (const e0 of base.programs.filter((x) => x.program)) {
        const errs0 = compileProgram(base, e0.file).errors.length;
        const ids = e0.program!.root.nodes.filter((x) => x.kind === 'block' && x.tag !== 'StartBlock' && x.tag !== 'PairedConfigurableMethodCall').map((x) => x.id).slice(0, 6);
        for (const id of ids) {
          const proj = await readProject(readFileSync(join(DIR!, f)), f);
          const e = proj.programs.find((x) => x.file === e0.file)!;
          const node = e.program!.root.nodes.find((x) => x.id === id)!;
          const start = e.program!.root.nodes.find((x) => x.kind === 'block' && x.tag === 'StartBlock');
          if (!start) continue;
          let changed: boolean;
          try {
            changed = relocate(proj, e, node, { after: start });
          } catch {
            continue; // 옮길 수 없는 것
          }
          if (!changed) continue;
          ok(proj, e, `${f} ${e.file} ${id}`);
          expect(compileProgram(proj, e.file).errors.length, `${f} ${e.file} ${id} 컴파일`).toBe(errs0);
          n++;
        }
      }
    }
    expect(n).toBeGreaterThan(5);
  }, 120000);
});

describe('실행 순서 선 끊기', () => {
  it('끊으면 뒤 블록이 떨어지고(실행 안 됨) 다시 붙이면 이어짐', async () => {
    const { cutWire, reachable } = await import('./edit');
    const proj = newProject('시험');
    const e = proj.programs[0];
    for (const vix of ['MoveUnlimited.vix', 'MediumMotorStop.vix', 'MoveUnlimited.vix']) insertAfter(proj, e, lastInChain(e.program!)!, { kind: 'block', vix });
    insertAfter(proj, e, lastInChain(e.program!)!, { kind: 'loop', vix: 'StopNever.vix' });
    const root = () => e.program!.root;
    expect(root().nodes.filter((n) => n.kind !== 'seq').every((n) => reachable(e.program!).has(n.id))).toBe(true);
    // 둘째 블록으로 들어가는 선 끊기
    const second = order(root())[2];
    const w = root().wires.find((x) => x.joints.some((j) => (j as { node?: string }).node === second.id && (j as { term?: string }).term === 'SequenceIn'))!;
    cutWire(proj, e, w.id);
    ok(proj, e, '끊기');
    const r = reachable(e.program!);
    expect(order(root()).map(tgt)).toEqual(['StartBlock.vix', 'MoveUnlimited.vix']);
    const loose = root().nodes.filter((n) => n.kind !== 'seq' && !r.has(n.id)).map(tgt);
    expect(loose).toEqual(expect.arrayContaining(['MediumMotorStop.vix', 'loop']));
    expect(compileProgram(proj, e.file).errors).toEqual([]);
    // 떨어진 블록을 앞 블록 위에 놓으면 다시 이어짐(뒤 블록은 떨어진 채)
    const first = order(root())[1];
    const st = root().nodes.find((n) => n.id === second.id)!;
    expect(relocate(proj, e, st, { after: first })).toBe(true);
    ok(proj, e, '다시 잇기');
    expect(order(root()).map(tgt)).toEqual(['StartBlock.vix', 'MoveUnlimited.vix', 'MediumMotorStop.vix']);
  });
});

describe('앞 자리(prevOf)', () => {
  it('앞 블록 · 반복 안 맨 앞 · 시작 블록', async () => {
    const { prevOf } = await import('./edit');
    const proj = newProject('시험');
    const e = proj.programs[0];
    for (const vix of ['MoveUnlimited.vix', 'MediumMotorStop.vix']) insertAfter(proj, e, lastInChain(e.program!)!, { kind: 'block', vix });
    insertAfter(proj, e, lastInChain(e.program!)!, { kind: 'loop', vix: 'StopNever.vix' });
    const root = () => e.program!.root;
    const [st, a, b, lp] = order(root());
    expect(prevOf(e.program!, st)).toBeNull();
    expect(prevOf(e.program!, b)).toEqual({ after: expect.objectContaining({ id: a.id }) });
    expect(prevOf(e.program!, lp)).toEqual({ after: expect.objectContaining({ id: b.id }) });
    // 반복 안 맨 앞 블록
    const loop = root().nodes.find((n) => n.kind === 'loop')!;
    expect(relocate(proj, e, root().nodes.find((n) => n.id === a.id)!, { loopStart: loop as never })).toBe(true);
    const inner = (e.program!.root.nodes.find((n) => n.kind === 'loop') as { body: { nodes: { id: string }[] } }).body.nodes.find((n) => n.id === a.id)!;
    expect(prevOf(e.program!, inner as never)).toEqual({ loopStart: expect.objectContaining({ kind: 'loop' }) });
  });
});
