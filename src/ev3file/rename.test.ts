import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { compileProgram } from '../compiler/compile';
import { readProject } from './project';
import { packBytes } from './save';
import { addProgram, newProject, renameProgram, renameProject } from './template';

const DIR = process.env.EV3_FIXTURES;

describe('이름 바꾸기', () => {
  it('프로젝트 · 프로그램 이름 — 저장했다 다시 열어도 그대로, 컴파일 됨', async () => {
    const proj = newProject('시험');
    addProgram(proj, 'Second');
    expect(() => renameProject(proj, '바뀐 프로젝트')).toThrow('영어');
    renameProject(proj, 'Renamed Project.ev3');
    expect(proj.title).toBe('Renamed Project');
    expect(proj.fileName).toBe('Renamed Project.ev3');
    expect(() => renameProgram(proj, proj.programs[0], '주행 1')).toThrow('영어');
    const e = renameProgram(proj, proj.programs[0], 'Drive 1');
    expect(e.file).toBe('Drive 1.ev3p');
    expect(proj.programs.map((x) => x.name)).toEqual(['Drive 1', 'Second']);
    expect(() => renameProgram(proj, e, 'Second')).toThrow('같은 이름');
    const re = await readProject(await packBytes(proj), proj.fileName);
    expect(re.title).toBe('Renamed Project');
    expect(re.programs.map((x) => x.name)).toEqual(['Drive 1', 'Second']);
    expect(compileProgram(re, 'Drive 1.ev3p').errors).toEqual([]);
  });

  it.skipIf(!DIR)('실제 프로젝트 파일에서 프로그램 이름 바꾸기 — 순서 · 컴파일 그대로', async () => {
    const proj = await readProject(readFileSync(join(DIR!, 'PID.ev3')), 'PID.ev3');
    const plain = proj.programs.find((x) => !x.myBlock && x.program)!;
    const before = proj.programs.map((x) => x.name);
    const ok1 = compileProgram(proj, plain.file).errors.length;
    const e = renameProgram(proj, plain, 'Renamed');
    const re = await readProject(await packBytes(proj), proj.fileName);
    expect(re.programs.map((x) => x.name)).toEqual(before.map((n) => (n === plain.name ? 'Renamed' : n)));
    expect(compileProgram(re, e.file).errors.length).toBe(ok1);
    const mb = re.programs.find((x) => x.myBlock);
    if (mb) expect(() => renameProgram(re, mb, 'x')).toThrow('내 블록');
  });
});
