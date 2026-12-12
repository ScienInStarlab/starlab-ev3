// 블록 정의 만들기 — 지시서 부록 B 의 ev3-blocks-registry.json · blocksmutation.xml(저장소 밖 참고 자료)에서
// 파일 호환에 필요한 '사실 정보'(vix · 그룹 · 모드 · 파라미터 이름 · 타입 · 방향 · 기본값 · 범위 · 센서 모드)만 뽑아
// src/blocks/std.gen.ts · src/blocks/mutations.gen.ts 를 만든다.
// LEGO 한국어 표시명(groupKo · modeKo · categoryKo · params[].ko)과 도움말 문구는 넣지 않는다 → 우리 말은 src/blocks/ko.ts.
//
//   node tools/gen-blocks.mjs [자료 폴더]   (기본: $EV3_REF 또는 /Volumes/owner/연구자료/EV3)
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = process.argv[2] || process.env.EV3_REF || '/Volumes/owner/연구자료/EV3';
const items = JSON.parse(readFileSync(join(dir, 'ev3-blocks-registry.json'), 'utf8'));

const KEEP_PARAM = ['name', 'type', 'dir', 'default', 'min', 'max', 'directive'];
const blocks = items
  .filter((i) => i.vix)
  .map((i) => {
    const o = { vix: i.vix, group: i.group, family: i.family, mode: i.mode };
    if (i.interface) o.interface = i.interface;
    if (i.category) o.category = i.category;
    if (i.hw) o.hw = { name: i.hw.Name, id: i.hw.ID, range: i.hw.Range, unit: i.hw.Unit };
    o.params = (i.params || []).map((p) => {
      const q = {};
      for (const k of KEEP_PARAM) if (p[k] !== undefined && p[k] !== null) q[k] = p[k];
      return q;
    });
    return o;
  });
const groups = [...new Map(items.map((i) => [i.group, { group: i.group, family: i.family }])).values()];

const head = (src) =>
  `// 자동 생성 — 손으로 고치지 말 것 (tools/gen-blocks.mjs, 원본: ${src})\n// LEGO 한국어 문구는 들어 있지 않음. 화면 글은 ko.ts.\n/* eslint-disable */\n`;

writeFileSync(
  new URL('../src/blocks/std.gen.ts', import.meta.url),
  head('ev3-blocks-registry.json') +
    `import type { StdBlockDef, StdGroupDef } from './types';\n\n` +
    `export const STD_GROUPS: StdGroupDef[] = ${JSON.stringify(groups, null, 1)};\n\n` +
    `export const STD_BLOCKS: StdBlockDef[] = ${JSON.stringify(blocks, null, 1)};\n`,
);

// blocksmutation.xml — 정규식으로 속성만 읽음(작고 단순한 파일)
const xml = readFileSync(join(dir, 'blocksmutation.xml'), 'utf8').replace(/^﻿/, '');
const muts = [...xml.matchAll(/<TerminalMutation([\s\S]*?)\/>/g)].map((m) => {
  const o = {};
  for (const a of m[1].matchAll(/(\w+)\s*=\s*"([^"]*)"/g)) o[a[1]] = a[2];
  return {
    vi: o.VIFileName,
    all: o.MutateAllVIs === 'True' || undefined,
    version: o.VersionMutationOccurred,
    oldName: o.OldTerminalName,
    newName: o.NewTerminalName,
    newType: o.NewTerminalDataType,
    newVi: o.NewVIFileName,
  };
});
writeFileSync(
  new URL('../src/blocks/mutations.gen.ts', import.meta.url),
  head('blocksmutation.xml') +
    `import type { TerminalMutation } from './types';\n\n` +
    `export const MUTATIONS: TerminalMutation[] = ${JSON.stringify(muts, null, 1)};\n`,
);
console.log(`블록 ${blocks.length} · 그룹 ${groups.length} · 변환 규칙 ${muts.length}`);
