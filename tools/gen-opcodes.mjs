// 펌웨어 소스(lms2012)의 bytecodes.h · bytecodes.c 에서 opcode 번호 · 서브코드 번호 · 파라미터 꼴을 뽑아
// src/compiler/opcodes.gen.ts 를 만든다(사실 정보 — 번호와 파라미터 종류만).
// 쓰는 법: FW_SRC=<lms2012/lms2012/source 폴더> npm run gen:op
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = process.env.FW_SRC;
if (!dir) {
  console.error('FW_SRC=<펌웨어 소스의 lms2012/lms2012/source> 를 주세요');
  process.exit(1);
}
const H = readFileSync(join(dir, 'bytecodes.h'), 'latin1').replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
const C = readFileSync(join(dir, 'bytecodes.c'), 'latin1').replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');

// typedef enum { A = 1, B, ... } NAME;
const enums = {};
for (const m of H.matchAll(/typedef\s+enum\s*\{([\s\S]*?)\}\s*(\w+)\s*;/g)) {
  const vals = {};
  let next = 0;
  for (let item of m[1].split(',')) {
    item = item.trim();
    if (!item) continue;
    const mm = item.match(/^(\w+)\s*(?:=\s*(.+))?$/);
    if (!mm) continue;
    let v = next;
    if (mm[2] !== undefined) {
      const e = mm[2].trim();
      if (/^(0x[0-9a-f]+|-?\d+)$/i.test(e)) v = Number(e);
      else if (e in vals) v = vals[e];
      else continue; // 식 — 쓰지 않음
    }
    vals[mm[1]] = v;
    next = v + 1;
  }
  enums[m[2]] = vals;
}
const OP = enums.OP;
if (!OP) throw new Error('OP enum 없음');

// SUBP 표 번호
const subpIdx = {};
const sm = C.match(/enum\s*\{([\s\S]*?SUBPS[\s\S]*?)\}/);
for (const it of sm[1].split(',')) {
  const mm = it.trim().match(/^(\w+)\s*=\s*(\d+)/);
  if (mm) subpIdx[mm[1]] = Number(mm[2]);
}
subpIdx.FILENAME_SUBP = subpIdx.ARRAY_SUBP; // #define FILENAME_SUBP ARRAY_SUBP
subpIdx.TST_SUBP = subpIdx.VM_SUBP;

const KIND = { PAR8: 'b', PAR16: 'h', PAR32: 'w', PARF: 'f', PARS: 's', PARV: 'v', PARNO: 'n', PARLAB: 'l', PARVALUES: 'V', SUBP: 'S' };
function pars(list) {
  const out = [];
  for (let p of list) {
    p = p.trim();
    if (!p || p === '0') continue;
    if (p in KIND) out.push(KIND[p]);
    else if (/_SUBP$/.test(p)) out.push('S:' + p);
    else throw new Error('모르는 파라미터 ' + p);
  }
  return out;
}

const ops = {};
for (const m of C.matchAll(/OC\(\s*(op\w+)\s*,([^)]*)\)/g)) {
  if (!(m[1] in OP)) continue;
  ops[m[1].slice(2)] = { code: OP[m[1]], pars: pars(m[2].split(',')) };
}
const subs = {};
for (const m of C.matchAll(/SC\(\s*(\w+_SUBP)\s*,\s*(\w+)\s*,([^)]*)\)/g)) {
  (subs[m[1]] ??= {})[m[2]] = pars(m[3].split(','));
}

// 서브코드 번호: 각 SUBP 의 이름이 들어 있는 enum 에서
function findSub(name, table) {
  // 표 이름과 짝인 enum 을 먼저(예: UI_READ_SUBP → UI_READ_SUBCODE)
  const base = table.replace(/_SUBP$/, '');
  const prefer = Object.keys(enums).filter((e) => e.startsWith(base));
  for (const e of [...prefer, ...Object.keys(enums)]) if (name in enums[e]) return enums[e][name];
  throw new Error(`서브코드 ${table}.${name} 번호 없음`);
}
const subTables = {};
for (const [t, list] of Object.entries(subs)) {
  subTables[t] = {};
  for (const [n, p] of Object.entries(list)) subTables[t][n] = { code: findSub(n, t), pars: p };
}

const head = `// 만든 파일 — tools/gen-opcodes.mjs (펌웨어 소스 bytecodes.h · bytecodes.c 의 번호 · 파라미터 꼴). 손으로 고치지 말 것.
// 파라미터 꼴: b DATA8 · h DATA16 · w DATA32 · f DATAF · s 문자열 · v 꼴 바뀜 · n 뒤 파라미터 수 · l 라벨 · V 마지막 값 개수만큼 더 · S:표 서브코드
`;
const body =
  `export interface OpDef { code: number; pars: string[] }\n` +
  `export const OPS: Record<string, OpDef> = ${JSON.stringify(ops, null, 0).replace(/\},"/g, '},\n  "')};\n\n` +
  `export const SUBS: Record<string, Record<string, OpDef>> = ${JSON.stringify(subTables, null, 0).replace(/\},"/g, '},\n  "')};\n`;
writeFileSync(new URL('../src/compiler/opcodes.gen.ts', import.meta.url), head + body);
console.log(`opcode ${Object.keys(ops).length}개, 서브코드 표 ${Object.keys(subTables).length}개`);
