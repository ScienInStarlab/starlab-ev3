// 추가 블록(RGB 컬러 센서) — 새 프로젝트에 넣어 컴파일 → 시험 VM · 파이썬으로 바꾸기. EV3_RGB=파일.ev3 이면 실제 프로젝트도.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { connect, insertAfter, lastInChain, modeChoices } from '../ev3file/edit';
import { walkBlocks } from '../ev3file/program';
import { supportStats, readProject } from '../ev3file/project';
import { setParam } from '../ev3file/save';
import { newProject } from '../ev3file/template';
import { compilePython } from '../python/compile';
import { ev3ToPython } from '../python/from-ev3';
import { paletteItems, tilesOf } from '../ui/palette';
import { compileProgram } from './compile';
import { Vm } from './vm';

function build(vix: string, outName: string, vals: Record<string, string> = {}) {
  const proj = newProject('시험');
  const e = proj.programs[0];
  const get = (id: string) => [...walkBlocks(e.program!.root)].find((b) => b.id === id)!;
  const a = insertAfter(proj, e, lastInChain(e.program!)!, { kind: 'block', vix });
  for (const [k, v] of Object.entries(vals)) setParam(proj, e, get(a).terms.find((t) => t.id === k)!, v);
  const d = insertAfter(proj, e, lastInChain(e.program!)!, { kind: 'block', vix: 'DisplayString.vix' });
  connect(proj, e, get(a), get(a).terms.find((t) => t.id === outName)!, get(d), get(d).terms.find((t) => t.id === 'Text')!);
  return { proj, e, a: get(a) };
}
/** 센서 값 → 화면에 나온 글 */
function shown(rbf: Uint8Array, rgb: number[]): string {
  const v = new Vm(rbf);
  v.sensor = (port, m) => (port !== 2 ? -1 : m % 100 === 4 ? rgb[Math.floor(m / 100)] : m === 3 ? 512 : -1);
  v.run();
  return String(v.hw.filter((h) => h.name === 'UI_DRAW.TEXT').pop()!.args.pop());
}

describe('RGB 컬러 센서 추가 블록', () => {
  it('RGB 읽기 — 센서 모드 4 의 세 값', () => {
    for (const [i, k] of ['Red', 'Green', 'Blue'].entries()) {
      const { proj, e } = build('ColorSensorRGBValue.vix', k);
      const r = compileProgram(proj, e.file);
      expect(r.errors).toEqual([]);
      expect(Number(shown(r.rbf!, [310, 45, 7]))).toBe([310, 45, 7][i]);
    }
  });
  it('RGB 비교 — 세 값 모두 기준 ± 차이 안(끝 값 포함)일 때만 참', () => {
    const { proj, e } = build('ColorSensorRGBDect.vix', 'Result', { Error_Amount: '10', Red_Range: '100', Green_Range: '50', Blue_Range: '30' });
    const r = compileProgram(proj, e.file);
    expect(r.errors).toEqual([]);
    const yes = shown(r.rbf!, [100, 50, 30]);
    const no = shown(r.rbf!, [0, 0, 0]);
    expect(yes).not.toBe(no);
    for (const x of [[110, 40, 30], [90, 60, 20]]) expect(shown(r.rbf!, x), String(x)).toBe(yes);
    for (const x of [[111, 50, 30], [89, 50, 30], [100, 61, 30], [100, 50, 19]]) expect(shown(r.rbf!, x), String(x)).toBe(no);
  });
  it('반사광 원래 값 — 센서 모드 3', () => {
    const { proj, e } = build('ColorSensorRawValue.vix', 'RawValue');
    const r = compileProgram(proj, e.file);
    expect(r.errors).toEqual([]);
    expect(Number(shown(r.rbf!, []))).toBe(512);
  });
  it('팔레트 추가 블록 탭에 한 칸(센서 탭에는 없음) · 모드 셋 · 기다리기 조건에는 없음', () => {
    expect(tilesOf('Sensor').some((t) => t.group === 'ColorSensorRGB')).toBe(false);
    expect(tilesOf('Addon').map((t) => t.thing)).toEqual([{ kind: 'block', vix: 'ColorSensorRGBValue.vix' }]);
    expect(paletteItems().filter((i) => /^ColorSensorR/.test(i.thing.vix ?? '')).map((i) => i.thing.kind)).toEqual(['block', 'block', 'block']);
    const { e, a } = build('ColorSensorRGBValue.vix', 'Red');
    expect(modeChoices(e.program!, a).map((d) => d.vix)).toEqual(['ColorSensorRGBValue.vix', 'ColorSensorRGBDect.vix', 'ColorSensorRawValue.vix']);
  });
  it('파이썬으로 — rgb() 로 바뀌고 컴파일됨', () => {
    for (const [v, o] of [['ColorSensorRGBValue.vix', 'Green'], ['ColorSensorRGBDect.vix', 'Result']]) {
      const { proj, e } = build(v, o);
      const src = ev3ToPython(proj, e.file).src;
      expect(src).toContain('.rgb()');
      expect(compilePython(src).errors).toEqual([]);
    }
  });
});

const REAL = process.env.EV3_RGB;
describe.skipIf(!REAL)('실제 프로젝트', () => {
  it('RGB 블록이 든 프로그램이 모두 지원 · 컴파일', async () => {
    const p = await readProject(new Uint8Array(readFileSync(REAL!)), 'x.ev3');
    expect(supportStats(p).missing.size).toBe(0);
    for (const e of p.programs.filter((x) => !x.myBlock)) {
      const r = compileProgram(p, e.file);
      expect(r.errors.map((x) => `${x.program} ${x.text}`), e.name).toEqual([]);
    }
  });
});
