// 스위치 칸: 측정 바꾸기(참/거짓 → 색) · 칸 더하기 · 지우기 · 기본 칸 · 칸 값
import { describe, expect, it } from 'vitest';
import { compileProgram } from '../compiler/compile';
import { layoutProgram } from '../model/layout';
import type { BlockNode, LoopNode, SwitchNode } from '../model/types';
import { addCase, changeMode, insertAfter, insertAt, lastInChain, modeChoices, removeCase, setCasePattern, setDefaultCase, switchKind } from './edit';
import { buildProject, type Ev3Project, type ProgramEntry } from './project';
import { newProject } from './template';

function check(proj: Ev3Project, e: ProgramEntry) {
  const again = buildProject(proj.files, proj.fileName).programs.find((x) => x.file === e.file)!;
  expect(again.error).toBeUndefined();
  const L = layoutProgram(again.program!);
  for (const w of L.wires) expect(w.unresolved, w.id).toBe(0);
  const r = compileProgram(proj, e.file);
  expect(r.errors.map((x) => x.text)).toEqual([]);
}

function sw(e: ProgramEntry): SwitchNode {
  const find = (ns: readonly any[]): SwitchNode | undefined => {
    for (const n of ns) {
      if (n.kind === 'switch') return n;
      if (n.kind === 'loop') { const r = find(n.body.nodes); if (r) return r; }
    }
    return undefined;
  };
  return find(e.program!.root.nodes)!;
}
function sel(e: ProgramEntry, s: SwitchNode): BlockNode {
  const find = (ns: readonly any[]): BlockNode | undefined => {
    for (const n of ns) {
      if (n.kind === 'block' && n.id === s.pairedId) return n;
      if (n.kind === 'loop') { const r = find(n.body.nodes); if (r) return r; }
    }
    return undefined;
  };
  return find(e.program!.root.nodes)!;
}

describe('스위치 칸', () => {
  for (const inLoop of [false, true]) it(inLoop ? '반복 안' : '맨 위', () => {
    const proj = newProject('시험');
    const e = proj.programs[0];
    if (inLoop) {
      insertAfter(proj, e, lastInChain(e.program!)!, { kind: 'loop', vix: 'StopNever.vix' });
      const loop = e.program!.root.nodes.find((n) => n.kind === 'loop') as LoopNode;
      insertAt(proj, e, { loopStart: loop }, { kind: 'switch', vix: 'TouchCompare.vix' });
    } else insertAfter(proj, e, lastInChain(e.program!)!, { kind: 'switch', vix: 'TouchCompare.vix' });
    check(proj, e);
    let s = sw(e);
    expect(s.dataType).toBe('Boolean');
    expect(() => addCase(proj, e, s)).toThrow();

    // 참/거짓 → 컬러 센서 색 측정: 칸이 검정 · 파랑으로
    expect(modeChoices(e.program!, sel(e, s)).some((d) => d.vix === 'ColorValue.vix')).toBe(true);
    changeMode(proj, e, sel(e, s), 'ColorValue.vix');
    check(proj, e);
    s = sw(e);
    expect(s.dataType).toBe('Int32');
    expect(switchKind(e.program!, s)).toBe('color');
    expect(s.cases.map((c) => c.pattern)).toEqual(['1', '2']);

    // 칸 더하기 — 초록, 노랑
    const h0 = s.rect.h;
    addCase(proj, e, sw(e));
    addCase(proj, e, sw(e));
    check(proj, e);
    s = sw(e);
    expect(s.cases.map((c) => c.pattern)).toEqual(['1', '2', '3', '4']);
    if (s.flat) expect(s.rect.h).toBeGreaterThan(h0);

    // 칸 값 · 기본 칸
    setCasePattern(proj, e, s, s.cases[3].id, '0');
    expect(() => setCasePattern(proj, e, sw(e), sw(e).cases[2].id, '1')).toThrow();
    setDefaultCase(proj, e, sw(e), sw(e).cases[3].id);
    check(proj, e);
    s = sw(e);
    expect(s.cases[3].pattern).toBe('0');
    expect(s.defaultCase).toBe(s.cases[3].id);

    // 칸 지우기 — 기본 칸을 지우면 첫 칸이 기본
    removeCase(proj, e, s, s.cases[3].id);
    check(proj, e);
    s = sw(e);
    expect(s.cases.length).toBe(3);
    expect(s.defaultCase).toBe(s.cases[0].id);
    removeCase(proj, e, s, s.cases[2].id);
    expect(() => removeCase(proj, e, sw(e), sw(e).cases[1].id)).toThrow();

    // 다시 참/거짓으로
    changeMode(proj, e, sel(e, sw(e)), 'TouchCompare.vix');
    check(proj, e);
    expect(sw(e).cases.map((c) => c.pattern)).toEqual(['True', 'False']);
  });
});
