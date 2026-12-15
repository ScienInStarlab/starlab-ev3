import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { compileProgram } from '../compiler/compile';
import type { BlockNode } from '../model/types';
import { changeMode, insertAt } from './edit';
import { readProject } from './project';
import { packBytes } from './save';
import { addVariable, newProject, varNamesOf } from './template';

const DIR = process.env.EV3_FIXTURES;
const blocks = (p: { root: { nodes: unknown[] } }) => p.root.nodes as BlockNode[];

describe('변수', () => {
  it('새 변수 추가 — 다시 열어도 목록에 있고, 새 변수 블록은 그 변수 이름으로', async () => {
    const proj = newProject();
    expect(() => addVariable(proj, '', 'X3Numeric')).toThrow();
    expect(() => addVariable(proj, 'a"b', 'X3Numeric')).toThrow();
    addVariable(proj, 'Speed', 'X3Numeric');
    addVariable(proj, 'Speed', 'X3Numeric'); // 같은 것은 한 번만
    addVariable(proj, 'Done', 'X3Boolean');
    expect(proj.variables).toEqual([{ name: 'Speed', type: 'X3Numeric' }, { name: 'Done', type: 'X3Boolean' }]);
    const e = proj.programs[0];
    const start = blocks(e.program!).find((n) => n.tag === 'StartBlock')!;
    const setId = insertAt(proj, e, { after: start }, { kind: 'block', vix: 'X3.Lib:GlobalSetSingle' });
    const set = blocks(e.program!).find((n) => n.id === setId)!;
    expect(set.terms.find((t) => t.id === 'name')!.value).toBe('Speed');
    const getId = insertAt(proj, e, { after: set }, { kind: 'block', vix: 'X3.Lib:GlobalGetSingle' });
    const get = blocks(e.program!).find((n) => n.id === getId)!;
    expect(get.terms.find((t) => t.id === 'name')!.value).toBe('Speed');
    // 모드를 바꿔도 변수 이름은 이어받음
    changeMode(proj, e, get, 'X3.Lib:GlobalGetBoolean');
    const get2 = blocks(e.program!).find((n) => n.id === getId)!;
    expect(get2.terms.find((t) => t.id === 'name')!.value).toBe('Speed');
    expect(compileProgram(proj, e.file).errors).toEqual([]);
    const re = await readProject(await packBytes(proj), proj.fileName);
    expect(varNamesOf(re, 'X3Numeric')).toEqual(['Speed']);
    expect(varNamesOf(re, 'X3Boolean')).toEqual(['Done']);
  });

  it('변수가 없으면 이름은 비어 있음', () => {
    const proj = newProject();
    const e = proj.programs[0];
    const start = blocks(e.program!).find((n) => n.tag === 'StartBlock')!;
    const id = insertAt(proj, e, { after: start }, { kind: 'block', vix: 'X3.Lib:GlobalGetString' });
    expect(blocks(e.program!).find((n) => n.id === id)!.terms.find((t) => t.id === 'name')!.value).toBe('');
  });

  it.skipIf(!DIR)('변수가 이미 있는 프로젝트에 추가 — 원래 변수 그대로', async () => {
    const proj = await readProject(readFileSync(join(DIR!, 'PID.ev3')), 'PID.ev3');
    const n0 = proj.variables.length;
    addVariable(proj, 'NewOne', 'X3NumericArray');
    const re = await readProject(await packBytes(proj), proj.fileName);
    expect(re.variables.length).toBe(n0 + 1);
    expect(re.variables[n0]).toEqual({ name: 'NewOne', type: 'X3NumericArray' });
    expect(re.variables.slice(0, n0)).toEqual(proj.variables.slice(0, n0));
  });
});
