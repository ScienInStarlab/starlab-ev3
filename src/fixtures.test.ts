// 실제 .ev3 모음으로 전체 시험 — EV3_FIXTURES=폴더 를 줄 때만 (파일은 저장소에 넣지 않음)
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { compileProgram } from './compiler/compile';
import { readProject, supportStats } from './ev3file/project';
import { walkBlocks } from './ev3file/program';
import { layoutProgram } from './model/layout';

const DIR = process.env.EV3_FIXTURES;

function* walk(d: string): Generator<string> {
  for (const f of readdirSync(d).sort()) {
    const p = join(d, f);
    if (statSync(p).isDirectory()) yield* walk(p);
    else if (/\.ev3$/i.test(f)) yield p;
  }
}

describe.skipIf(!DIR)('EV3_FIXTURES 의 모든 .ev3', () => {
  it('모든 프로그램을 읽고, 와이어 끝점을 모두 찾음', async () => {
    const rows: string[] = [];
    let programs = 0, wires = 0, total = 0, supported = 0;
    for (const f of walk(DIR!)) {
      const p = await readProject(readFileSync(f), f);
      for (const e of p.programs) {
        programs++;
        expect(e.error, `${f} ${e.file}`).toBeUndefined();
        const L = layoutProgram(e.program!);
        for (const w of L.wires) {
          wires++;
          expect(w.unresolved, `${f} ${e.file} ${w.id}`).toBe(0);
        }
      }
      const st = supportStats(p);
      total += st.total;
      supported += st.supported;
      rows.push(`${relative(DIR!, f)}\t프로그램 ${p.programs.length}\t블록 ${st.total}\t지원 ${st.supported}\t${[...st.missing.keys()].join(', ')}`);
    }
    rows.push(`합계\t프로그램 ${programs}\t와이어 ${wires}\t블록 ${total}\t지원 ${supported}`);
    console.log(rows.join('\n'));
    // 결과 요약은 저장소 밖(.gitignore)에
    await expect(rows.join('\n') + '\n').toMatchFileSnapshot('../test-snapshots/fixtures.txt');
  }, 300_000);

  it('골든 — 프로그램마다 파싱 결과 · 컴파일 결과 스냅샷', async () => {
    const h = (x: unknown) => createHash('sha1').update(typeof x === 'string' ? x : JSON.stringify(x)).digest('hex').slice(0, 12);
    const h8 = (b: Uint8Array) => createHash('sha1').update(b).digest('hex').slice(0, 12);
    const rows: string[] = [];
    let n = 0;
    for (const f of walk(DIR!)) {
      const p = await readProject(readFileSync(f), f);
      for (const e of p.programs) {
        n++;
        const prog = e.program!;
        const blocks = [...walkBlocks(prog.root)];
        const parsed = h(prog);
        let comp = '내 블록';
        if (!e.myBlock) {
          const r = compileProgram(p, e.file);
          comp = r.rbf ? `rbf ${r.rbf.length}B ${h8(r.rbf)}` : `오류 ${r.errors.length}`;
        }
        rows.push(`${relative(DIR!, f)}\t${e.file}\t블록 ${blocks.length}\t파싱 ${parsed}\t${comp}`);
      }
    }
    rows.push(`합계 프로그램 ${n}`);
    await expect(rows.join('\n') + '\n').toMatchFileSnapshot('../test-snapshots/programs.txt');
  }, 600_000);
});
