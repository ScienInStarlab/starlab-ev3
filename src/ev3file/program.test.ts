// 직접 만든 작은 XML 로 파서를 시험 (실제 학생 · 대회 파일은 저장소에 넣지 않음)
import { describe, expect, it } from 'vitest';
import { parseProgram, walkBlocks } from './program';
import { layoutProgram } from '../model/layout';
import type { LoopNode, SwitchNode } from '../model/types';

const T = (id: string, dir: string, type: string, x: number, y: number, extra = '') =>
  `<Terminal Id="${id}" Direction="${dir}" ${extra} DataType="${type}" Hotspot="0.5 0.5" Bounds="${x} ${y} 10 10" />`;

const XML = `﻿<?xml version="1.0" encoding="utf-8"?>
<SourceFile Version="1.0.2.10" xmlns="http://www.ni.com/SourceModel.xsd">
<VirtualInstrument IsTopLevel="false" Version="1.0.2.0" OverridingModelDefinitionType="X3VIDocument" xmlns="http://www.ni.com/VirtualInstrument.xsd">
<BlockDiagram Name="__RootDiagram__">
  <StartBlock Id="n1" Bounds="0 0 40 60" Target="X3\\.Lib:StartBlockTest">
    ${T('SequenceOut', 'Output', 'NationalInstruments:SourceModel:DataTypes:X3SequenceWireDataType', 40, 20, 'Wire="w1"')}
  </StartBlock>
  <ConfigurableWhileLoop Id="n2" Bounds="100 0 400 200" DiagramId="d1" InterruptName="01">
    ${T('SequenceIn', 'Input', 'NationalInstruments:SourceModel:DataTypes:X3SequenceWireDataType', 0, 20, 'Wire="w1"')}
    <ConfigurableWhileLoop.BuiltInMethod CallType="StopCondition">
      <ConfigurableMethodCall Id="n3" Bounds="300 20 60 80" Target="X3\\.Lib:WaitUnlimited">
      </ConfigurableMethodCall>
    </ConfigurableWhileLoop.BuiltInMethod>
    <ConfigurableMethodCall Id="n1" Bounds="20 20 80 100" Target="MoveUnlimited\\.vix">
      <ConfigurableMethodTerminal ConfiguredValue="1.B+C">${T('Ports', 'Input', 'String', 0, 30)}</ConfigurableMethodTerminal>
      <ConfigurableMethodTerminal ConfiguredValue="50">${T('Steering', 'Input', 'Single', 0, 40)}</ConfigurableMethodTerminal>
      <ConfigurableMethodTerminal ConfiguredValue="75">${T('Power', 'Input', 'Single', 0, 50)}</ConfigurableMethodTerminal>
    </ConfigurableMethodCall>
    <ConfigurableCaseStructure Id="n4" Bounds="120 20 200 150" Selected="c2" Default="c1" DataType="Boolean">
      <ConfigurableCaseStructure.Case Id="c1" Bounds="5 20 190 120" Pattern="True">
        <ConfigurableMethodCall Id="n1" Bounds="10 10 60 60" Target="X3\\.Lib:GlobalSetSingle"></ConfigurableMethodCall>
      </ConfigurableCaseStructure.Case>
      <ConfigurableCaseStructure.Case Id="c2" Bounds="5 20 190 120" Pattern="False">
        <ConfigurableMethodCall Id="n1" Bounds="10 10 60 60" Target="NotARealBlock\\.vix"></ConfigurableMethodCall>
      </ConfigurableCaseStructure.Case>
    </ConfigurableCaseStructure>
  </ConfigurableWhileLoop>
  <Wire Id="w1" Joints="N(n1:SequenceOut) h(30) N(n2:SequenceIn)" />
  <Comment Id="n9" Bounds="0 300 120 40"><Content>메모 한 줄</Content></Comment>
</BlockDiagram>
</VirtualInstrument>
</SourceFile>`;

describe('parseProgram', () => {
  const p = parseProgram('Test.ev3p', XML);

  it('읽는 정보', () => {
    expect(p.name).toBe('Test');
    expect(p.version).toBe('1.0.2.0');
    const kinds = p.root.nodes.map((n) => n.kind);
    expect(kinds).toContain('loop');
    expect(kinds).toContain('comment');
  });

  it('반복 · 스위치 구조', () => {
    const loop = p.root.nodes.find((n) => n.kind === 'loop') as LoopNode;
    expect(loop.interrupt).toBe('01');
    expect(loop.stop?.target).toBe('X3.Lib:WaitUnlimited');
    const sw = loop.body.nodes.find((n) => n.kind === 'switch') as SwitchNode;
    expect(sw.cases.map((c) => c.pattern)).toEqual(['True', 'False']);
    expect(sw.selected).toBe('c2');
    const move = loop.body.nodes.find((n) => n.kind === 'block');
    expect(move && move.kind === 'block' && move.terms.find((t) => t.id === 'Ports')?.value).toBe('1.B+C');
  });

  it('모든 블록 걷기 — 같은 Id 가 겹마다 다시 나와도', () => {
    const targets = [...walkBlocks(p.root)].map((b) => b.target);
    expect(targets).toEqual(expect.arrayContaining(['MoveUnlimited.vix', 'X3.Lib:GlobalSetSingle', 'NotARealBlock.vix']));
  });

  it('배치: 부모 기준 좌표 → 절대 좌표, 와이어 끝점 찾기', () => {
    const L = layoutProgram(p);
    const move = L.blocks.find((b) => b.node.target === 'MoveUnlimited.vix')!;
    expect(move.abs).toEqual({ x: 120, y: 20, w: 80, h: 100 });
    // 탭형 스위치는 Selected 칸만
    expect(L.blocks.some((b) => b.node.target === 'NotARealBlock.vix')).toBe(true);
    expect(L.blocks.some((b) => b.node.target === 'X3.Lib:GlobalSetSingle')).toBe(false);
    const w = L.wires.find((x) => x.id === 'w1')!;
    expect(w.unresolved).toBe(0);
    expect(w.seq).toBe(true);
    expect(w.lines[0]).toEqual([[45, 25], [75, 25], [105, 25]]);
  });

  it('다른 칸을 고르면 그 칸 블록', () => {
    const loop = p.root.nodes.find((n) => n.kind === 'loop') as LoopNode;
    const sw = loop.body.nodes.find((n) => n.kind === 'switch') as SwitchNode;
    const L = layoutProgram(p, { shownCase: new Map([[sw, 'c1']]) });
    expect(L.blocks.some((b) => b.node.target === 'X3.Lib:GlobalSetSingle')).toBe(true);
  });

  it('깨진 XML 은 오류', () => {
    expect(() => parseProgram('x.ev3p', '<a><b></a>')).toThrow();
  });
});
