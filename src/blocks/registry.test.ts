import { describe, expect, it } from 'vitest';
import { STD_BLOCKS, STD_GROUPS } from './std.gen';
import { MUTATIONS } from './mutations.gen';
import { GROUP_KO } from './ko';
import { allStdBlocks, lookupBlock, matchParam, mutateTerminal, paramKo } from './registry';
import { formatPort, formatValue, summary } from './format';
import type { BlockNode } from '../model/types';

describe('블록 정의 (부록 B 에서 만든 사실 정보)', () => {
  it('수가 맞음', () => {
    expect(STD_BLOCKS.length).toBe(238);
    expect(STD_GROUPS.length).toBe(47);
    expect(MUTATIONS.length).toBe(181);
  });

  it('LEGO 한국어 문구를 담지 않음', () => {
    const json = JSON.stringify([STD_BLOCKS, STD_GROUPS, MUTATIONS]);
    expect(json).not.toMatch(/"ko"|Ko"/);
    expect(json).not.toMatch(/[가-힣]/);
  });

  it('모든 그룹 · 파라미터에 우리 한국어 이름', () => {
    for (const g of STD_GROUPS) expect(GROUP_KO[g.group], g.group).toBeTruthy();
    for (const b of allStdBlocks()) for (const p of b.params) expect(paramKo(p.name), p.name).toMatch(/[가-힣A-Za-z]/);
  });

  it('찾기 — 이스케이프 · 플레이스홀더 · 내 블록 · 추가 블록', () => {
    expect(lookupBlock('X3\\.Lib:GlobalSetSingle').supported).toBe(true);
    expect(lookupBlock('MoveUnlimited\\.vix').def?.group).toBe('Move');
    const mine = lookupBlock('init_gyro\\.ev3p', new Set(['init_gyro']));
    expect(mine.myBlock).toBe('init_gyro');
    const third = lookupBlock('HTAngleSensorAccum\\.vix');
    expect(third.supported).toBe(false);
    expect(third.why).toBeTruthy();
  });

  it('파라미터 맞추기: Id → 바뀐 이름 → 순서', () => {
    const def = lookupBlock('MoveUnlimited.vix').def!;
    expect(matchParam(def, ['Ports'], 0)?.name).toBe(def.params[0].name);
    expect(matchParam(def, ['없는이름'], 1)?.name).toBe(def.params[1].name);
  });

  it('버전 변환 규칙은 옛 버전 파일에만', () => {
    const m = MUTATIONS.find((x) => x.vi && !x.all && x.oldName !== x.newName && MUTATIONS.filter((y) => y.oldName === x.oldName).length === 1)!;
    expect(mutateTerminal(m.vi!, m.oldName, '0.0.0.1')).toBe(m.newName);
    expect(mutateTerminal(m.vi!, m.oldName, '99.0.0.0')).toBe(m.oldName);
  });
});

describe('값 보여 주기', () => {
  it('포트 · 비교 · 색', () => {
    expect(formatPort('1.B+C')).toBe('B+C');
    expect(formatPort('2.4')).toBe('브릭2 4');
    expect(formatValue('Comparison Type', '4', 'Int32')).toBe('<');
    expect(formatValue('Set of colors', '[1,5]', 'Int32[]')).toBe('검정, 빨강');
    expect(formatValue('Brake At End', 'True', 'Boolean')).toBe('브레이크');
  });

  it('한 줄 요약', () => {
    const b: BlockNode = {
      kind: 'block', id: 'n1', rect: { x: 0, y: 0, w: 1, h: 1 }, target: 'MoveUnlimited.vix',
      terms: [
        { id: 'Ports', canon: 'Ports', dir: 'in', type: 'String', rect: { x: 0, y: 0, w: 1, h: 1 }, hot: [0, 0], param: true, value: '1.B+C' },
      ],
    } as BlockNode;
    expect(summary(b)).toContain('B+C');
  });
});
