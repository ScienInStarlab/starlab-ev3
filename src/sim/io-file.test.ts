import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { modelText, flattenParts } from './io-file';

const FIX = process.env.EV3_FIXTURES;
const IO = FIX ? join(FIX, 'ev3_motorbike_Instruction', 'EV3_Motorbike+.io') : '';

describe('Studio .io 읽기', () => {
  it('LDraw 글은 그대로', async () => {
    const t = await modelText('a.ldr', new TextEncoder().encode('0 FILE a.ldr\n1 4 0 0 0 1 0 0 0 1 0 0 0 1 3001.dat\n'));
    expect(flattenParts(t)).toHaveLength(1);
  });
  it.skipIf(!IO || !existsSync(IO))('암호 걸린 .io 에서 모형 · 부품', async () => {
    const t = await modelText('a.io', new Uint8Array(readFileSync(IO)));
    expect(t.startsWith('0 FILE')).toBe(true);
    const p = flattenParts(t);
    expect(p.length).toBeGreaterThan(150);
    expect(p.filter((x) => x.file === '95658.dat')).toHaveLength(2); // 큰 모터 둘
  });
});
