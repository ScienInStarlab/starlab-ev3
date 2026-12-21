// .ev3 → 파이썬 바꾸기 — 바꾼 글이 컴파일되고, 블록으로 돌린 것과 같은 화면 · 소리 · 불빛을 내는지
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { insertAfter, lastInChain, type NewThing } from '../ev3file/edit';
import { walkBlocks } from '../ev3file/program';
import { readProject, type Ev3Project, type ProgramEntry } from '../ev3file/project';
import { setParam } from '../ev3file/save';
import { newProject } from '../ev3file/template';
import { compileProgram } from '../compiler/compile';
import { Vm } from '../compiler/vm';
import { compilePython } from './compile';
import { ev3ToPython } from './from-ev3';

const SEEN = /^(UI_DRAW\.(TEXT|LINE|CIRCLE|RECT|PIXEL|FILLRECT|FILLCIRCLE|BMPFILE)|SOUND\.(TONE|PLAY)|UI_WRITE\.LED)$/;
/** 화면 · 소리 · 불빛 (모터는 블록 · 파이썬이 쓰는 명령이 달라 빼고 봄) */
function trace(rbf: Uint8Array, steps = 300000): string[] {
  const v = new Vm(rbf);
  v.io = { hw: () => undefined } as never;
  v.run(steps, 2e5);
  return v.hw
    .filter((h) => SEEN.test(h.name))
    .slice(0, 40)
    .map((h) => `${h.name}(${h.args.map((a) => (typeof a === 'number' ? Math.round(a) : a)).join(',')})`);
}
function both(proj: Ev3Project, file: string) {
  const b = compileProgram(proj, file);
  expect(b.errors.map((x) => x.text)).toEqual([]);
  const r = ev3ToPython(proj, file);
  const py = compilePython(r.src);
  expect(py.errors.map((x) => `${x.line}: ${x.text}`)).toEqual([]);
  return { block: trace(b.rbf!), py: trace(py.rbf!), r };
}
function build(steps: [NewThing, Record<string, string>?][]): { proj: Ev3Project; e: ProgramEntry } {
  const proj = newProject('시험');
  const e = proj.programs[0];
  for (const [thing, vals] of steps) {
    const id = insertAfter(proj, e, lastInChain(e.program!)!, thing);
    const b = [...walkBlocks(e.program!.root)].find((x) => x.id === id) ?? (e.program!.root.nodes.find((x) => x.id === id) as { stop?: never })?.stop;
    for (const [k, v] of Object.entries(vals ?? {})) {
      const t = (b as { terms: { id: string }[] }).terms.find((x) => x.id === k);
      if (!t) throw new Error(`${k} 없음`);
      setParam(proj, e, t as never, v);
    }
  }
  return { proj, e };
}

describe('.ev3 → 파이썬', () => {
  it('글자 · 소리 · 모터 블록 — 같은 화면 · 소리, 읽기 좋은 글', () => {
    const { proj, e } = build([
      [{ kind: 'block', vix: 'DisplayString.vix' }, { Text: '안녕' }],
      [{ kind: 'block', vix: 'PlayTone.vix' }, { Frequency: '523', Duration: '0.5' }],
      [{ kind: 'block', vix: 'MotorDistance.vix' }, { Speed: '40', Degrees: '360' }],
    ]);
    const { block, py, r } = both(proj, e.file);
    expect(py).toEqual(block);
    expect(block.some((x) => x.includes('안녕'))).toBe(true);
    expect(r.src).toContain('ev3.speaker.beep(523, 500)');
    expect(r.src).toContain('.run_angle(420, 360)');
    expect(r.todo).toBe(0);
  });

  it('반복 블록 — 횟수만큼 (EV3 Lab 처럼 0 이어도 한 번)', () => {
    const { proj, e } = build([[{ kind: 'loop', vix: 'StopAfterNumberIterations.vix' }, { 'Iterations To Run': '0' }]]);
    const r = ev3ToPython(proj, e.file);
    expect(r.src).toContain('for _ in range(1):');
    expect(compilePython(r.src).errors).toEqual([]);
  });

  it('바꾸지 못하는 블록은 TODO 로 남기고 컴파일은 됨', () => {
    const { proj, e } = build([
      [{ kind: 'block', vix: 'FileWriteText.vix' }, { FileName: 'log', TextIn: 'hi' }],
      [{ kind: 'block', vix: 'FileReadNumeric.vix' }, { FileName: 'log' }],
    ]);
    const r = ev3ToPython(proj, e.file);
    expect(r.todo).toBe(2);
    expect(r.src).toMatch(/# TODO: .*파일/);
    expect(r.notes.length).toBeGreaterThan(0);
    expect(compilePython(r.src).errors).toEqual([]);
  });
});

// 시험 파일(저장소 밖) — 모든 프로그램이 컴파일되고 화면 · 소리 · 불빛이 블록과 같음
const DIR = process.env.EV3_FIXTURES;
function* ev3s(d: string): Generator<string> {
  for (const f of readdirSync(d).sort()) {
    const p = join(d, f);
    if (statSync(p).isDirectory()) yield* ev3s(p);
    else if (/\.ev3$/i.test(f)) yield p;
  }
}
describe.skipIf(!DIR)('.ev3 → 파이썬 (시험 파일)', () => {
  it('모든 프로그램', async () => {
    let progs = 0;
    let same = 0;
    const bad: string[] = [];
    for (const f of ev3s(DIR!)) {
      const p = await readProject(readFileSync(f), f);
      for (const e of p.programs) {
        if (!e.program || e.myBlock) continue;
        progs++;
        const r = ev3ToPython(p, e.file);
        const py = compilePython(r.src);
        if (py.errors.length) {
          bad.push(`${f} ${e.file} ${py.errors[0].line}: ${py.errors[0].text}`);
          continue;
        }
        const b = compileProgram(p, e.file);
        if (!b.rbf) continue;
        // LED 깜빡임은 파이썬에 없어 켜기로 바꿈 — 불빛은 색만 견줌
        const norm = (t: string[]) => t.map((x) => x.replace(/^UI_WRITE\.LED\((\d+)\)$/, (_m, k) => `LED(${'0' + ['', '1', '2', '3', '1', '2', '3', '1', '2', '3'][Number(k)]})`));
        if (norm(trace(b.rbf)).join('\n') === norm(trace(py.rbf!)).join('\n')) same++;
        else bad.push(`${f} ${e.file}: 화면 · 소리가 다름`);
      }
    }
    expect(bad).toEqual([]);
    expect(progs).toBeGreaterThan(40);
    expect(same).toBeGreaterThan(40);
  }, 600000);
});
