// 실제 스파이크 앱 파일로 시험 (파일은 저장소에 넣지 않음 — 있으면만 돎)
import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import * as Blockly from 'blockly/core';
import { registerSpikeBlocks } from './blocks';
import { sbToBlockly, blocklyToSb, type SBlocks } from './sb3';
import { blocksToPython } from './python';

const DIR = process.env.WB_DIR ?? '';
const OUT = process.env.WB_OUT ?? '';
describe.skipIf(!DIR || !existsSync(DIR))('실제 워드 블록 파일', () => {
  it('파이썬으로 · 편집기로 갔다 오기', () => {
    registerSpikeBlocks();
    for (const n of readdirSync(DIR)) {
      const p = `${DIR}/${n}/sb/project.json`;
      if (!existsSync(p)) continue;
      const pj = JSON.parse(readFileSync(p, 'utf8'));
      const t = pj.targets.find((x: { isStage: boolean }) => !x.isStage);
      const vars = Object.entries(t.variables as Record<string, [string]>).map(([id, v]) => ({ id, name: v[0] }));
      const names = Object.fromEntries(vars.map((v) => [v.id, v.name]));
      const g = blocksToPython(t.blocks, names);
      expect(g.unknown, n).toEqual([]);
      const ws = new Blockly.Workspace();
      const bj = sbToBlockly(t.blocks, vars);
      Blockly.serialization.workspaces.load({ blocks: bj.blocks, variables: vars }, ws);
      const back = Blockly.serialization.workspaces.save(ws) as never;
      const sb2 = blocklyToSb(back, (s) => `bc_${s}`) as SBlocks;
      const g2 = blocksToPython(sb2, names);
      // 갔다 와도 같은 코드
      expect(g2.code.replace(/stack_\d+/g, 's'), n).toBe(g.code.replace(/stack_\d+/g, 's'));
      const cnt = (b: SBlocks) => Object.values(b).filter((x) => !Array.isArray(x) && !(x as { shadow: boolean }).shadow).length;
      expect(cnt(sb2), n).toBe(cnt(t.blocks));
      if (OUT) writeFileSync(`${OUT}/${n}.py`, g.code);
    }
  });
});
