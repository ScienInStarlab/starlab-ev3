import { describe, it, expect } from 'vitest';
import * as Blockly from 'blockly/core';
import { registerSpikeBlocks } from './blocks';
import { BLOCKS, MENUS } from './catalog';
import { blocklyToSb, sbToBlockly, type SBlocks } from './sb3';
import { blocksToPython } from './python';
import { readLlsp3, writeWordLlsp3, sb3Project } from '../llsp3';

// 스파이크 앱 파일 모양 그대로 만든 작은 프로젝트
const P: SBlocks = {
  h: { opcode: 'flipperevents_whenProgramStarts', next: 'm', parent: null, inputs: {}, fields: {}, shadow: false, topLevel: true, x: 0, y: 0 },
  m: { opcode: 'flippermotor_motorTurnForDirection', next: 'r', parent: 'h', inputs: { PORT: [1, 'mp'], DIRECTION: [1, 'md'], VALUE: [1, [4, '90']] }, fields: { UNIT: ['degrees', null] }, shadow: false, topLevel: false },
  mp: { opcode: 'flippermotor_multiple-port-selector', next: null, parent: 'm', inputs: {}, fields: { 'field_flippermotor_multiple-port-selector': ['AB', null] }, shadow: true, topLevel: false },
  md: { opcode: 'flippermotor_custom-icon-direction', next: null, parent: 'm', inputs: {}, fields: { 'field_flippermotor_custom-icon-direction': ['counterclockwise', null] }, shadow: true, topLevel: false },
  r: { opcode: 'control_repeat', next: null, parent: 'm', inputs: { TIMES: [1, [6, '3']], SUBSTACK: [2, 'i'] }, fields: {}, shadow: false, topLevel: false },
  i: { opcode: 'control_if', next: null, parent: 'r', inputs: { CONDITION: [2, 'c'], SUBSTACK: [2, 's'] }, fields: {}, shadow: false, topLevel: false },
  c: { opcode: 'flippersensors_isColor', next: null, parent: 'i', inputs: { PORT: [1, 'cp'], VALUE: [1, 'cv'] }, fields: {}, shadow: false, topLevel: false },
  cp: { opcode: 'flippersensors_color-sensor-selector', next: null, parent: 'c', inputs: {}, fields: { 'field_flippersensors_color-sensor-selector': ['C', null] }, shadow: true, topLevel: false },
  cv: { opcode: 'flippersensors_color-selector', next: null, parent: 'c', inputs: {}, fields: { 'field_flippersensors_color-selector': ['9', null] }, shadow: true, topLevel: false },
  s: { opcode: 'data_setvariableto', next: 'w', parent: 'i', inputs: { VALUE: [3, 'add', [10, '0']] }, fields: { VARIABLE: ['n', 'vid'] }, shadow: false, topLevel: false },
  add: { opcode: 'operator_add', next: null, parent: 's', inputs: { NUM1: [3, [12, 'n', 'vid'], [4, '']], NUM2: [1, [4, '1']] }, fields: {}, shadow: false, topLevel: false },
  w: { opcode: 'flippermove_steer', next: null, parent: 's', inputs: { STEERING: [1, 'sw'], VALUE: [1, [4, '2']] }, fields: { UNIT: ['rotations', null] }, shadow: false, topLevel: false },
  sw: { opcode: 'flippermove_rotation-wheel', next: null, parent: 'w', inputs: {}, fields: { 'field_flippermove_rotation-wheel': ['right: 100', null] }, shadow: true, topLevel: false },
};

describe('워드 블록', () => {
  it('모든 블록 · 메뉴가 Blockly 에 올라감', () => {
    registerSpikeBlocks();
    for (const b of BLOCKS) expect(Blockly.Blocks[b.op], b.op).toBeTruthy();
    for (const m of MENUS) expect(Blockly.Blocks[m.op], m.op).toBeTruthy();
  });
  it('파이썬으로 바꿈', () => {
    const g = blocksToPython(P, { vid: 'n' });
    expect(g.unknown).toEqual([]);
    expect(g.code).toContain('await _turn([port.A, port.B], -1, 90, "degrees")');
    expect(g.code).toContain('for _ in range(int(_n(3))):');
    expect(g.code).toContain('color_sensor.color(port.C) == _n(9)');
    expect(g.code).toContain('V["n"] = (_n(V["n"]) + _n(1))');
    expect(g.code).toContain('await _steer(100, 2, "rotations")');
    expect(g.code).toContain('runloop.run(stack_0())');
  });
  it('편집기로 갔다 와도 같음', () => {
    registerSpikeBlocks();
    const ws = new Blockly.Workspace();
    const vars = [{ id: 'vid', name: 'n' }];
    Blockly.serialization.workspaces.load({ blocks: sbToBlockly(P, vars).blocks, variables: vars }, ws);
    const back = blocklyToSb(Blockly.serialization.workspaces.save(ws) as never, (s) => s);
    expect(blocksToPython(back, { vid: 'n' }).code).toBe(blocksToPython(P, { vid: 'n' }).code);
    const ops = (b: SBlocks) => Object.values(b).filter((x) => !Array.isArray(x)).map((x) => (x as { opcode: string }).opcode).sort();
    expect(ops(back)).toEqual(ops(P));
  });
  it('.llsp3 워드 블록 저장 · 열기', async () => {
    const blob = await writeWordLlsp3('시험', sb3Project(P, { vid: ['n', 0] }, {}, ['flipperevents', 'flippermotor']), 3);
    const r = await readLlsp3(new Uint8Array(await blob.arrayBuffer()));
    expect(r.type).toBe('word-blocks');
    expect(r.slot).toBe(3);
    const t = r.project!.targets.find((x) => !x.isStage)!;
    expect(Object.keys(t.blocks).length).toBe(Object.keys(P).length);
    expect(r.project!.extensions).toEqual(['flipperevents', 'flippermotor']);
  });
});
