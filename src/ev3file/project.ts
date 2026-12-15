// .ev3(ZIP) 프로젝트 읽기 — 모든 파일을 그대로 쥐고(4단계 다시 저장 때 보존), 프로그램 · 내 블록 · 변수 목록을 만든다.
import { L } from '../i18n';
import JSZip from 'jszip';
import { lookupBlock } from '../blocks/registry';
import type { Program } from '../model/types';
import { parseProgram, walkBlocks } from './program';
import { findAll, parseXml } from './xml';

export interface ProgramEntry {
  /** ZIP 안 파일 이름 */
  file: string;
  name: string;
  /** .mbxml 이 있으면 내 블록 */
  myBlock: boolean;
  program?: Program;
  error?: string;
}

export interface Variable {
  name: string;
  /** X3Numeric · X3Boolean · X3String · X3NumericArray · X3BooleanArray */
  type: string;
}

export interface Ev3Project {
  /** 연 파일 이름 */
  fileName: string;
  title: string;
  /** ZIP 안 모든 파일(이름 → 바이트), 순서 그대로 */
  files: Map<string, Uint8Array>;
  programs: ProgramEntry[];
  variables: Variable[];
  sounds: string[];
  images: string[];
  /** 보존만 하는 파일 */
  others: string[];
  /** ZIP 안 파일 날짜(다시 저장할 때 그대로) */
  dates?: Map<string, Date>;
  /** 저장하지 않은 수정이 있음 */
  dirty?: boolean;
}

const utf8 = new TextDecoder('utf-8');
export function text(bytes: Uint8Array): string {
  return utf8.decode(bytes).replace(/^﻿/, '');
}

export async function readProject(data: ArrayBuffer | Uint8Array, fileName: string): Promise<Ev3Project> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(data);
  } catch {
    throw new Error(L('.ev3 파일이 아니에요 (ZIP 으로 열 수 없어요)', "Not an .ev3 file (can't open it as ZIP)"));
  }
  const files = new Map<string, Uint8Array>();
  const dates = new Map<string, Date>();
  for (const f of Object.values(zip.files)) {
    if (f.dir) continue;
    files.set(f.name, await f.async('uint8array'));
    dates.set(f.name, f.date);
  }
  const p = buildProject(files, fileName);
  p.dates = dates;
  return p;
}

export function buildProject(files: Map<string, Uint8Array>, fileName: string): Ev3Project {
  const names = [...files.keys()];
  const proj: Ev3Project = {
    fileName,
    title: fileName.replace(/\.ev3$/i, ''),
    files,
    programs: [],
    variables: [],
    sounds: [],
    images: [],
    others: [],
  };
  const t = files.get('___ProjectTitle');
  // ___ProjectTitle 이 기본값 'Project' 면 파일 이름이 더 알아보기 쉬움
  const tt = t ? text(t).trim() : '';
  if (tt && tt !== 'Project') proj.title = tt;

  // 프로그램 순서 = Project.lvprojx 에 적힌 순서, 없으면 ZIP 순서
  let order: string[] = [];
  const lv = files.get('Project.lvprojx');
  if (lv) {
    try {
      const doc = parseXml(text(lv));
      order = findAll(doc, 'SourceFileReference')
        .map((e) => e.getAttribute('StoragePath') || '')
        .filter((s) => /\.ev3p$/i.test(s));
      proj.variables = findAll(doc, 'Datum')
        .filter((e) => (e.getAttribute('Kind') || 'Variable') === 'Variable')
        .map((e) => ({ name: e.getAttribute('Name') || '', type: e.getAttribute('Type') || '' }));
    } catch {
      /* 목록을 못 읽어도 프로그램은 ZIP 에서 찾음 */
    }
  }
  const ev3p = names.filter((n) => /\.ev3p$/i.test(n));
  const seen = new Set<string>();
  const progFiles: string[] = [];
  for (const n of [...order, ...ev3p]) {
    if (!files.has(n) || seen.has(n)) continue;
    seen.add(n);
    progFiles.push(n);
  }

  for (const file of progFiles) {
    const e: ProgramEntry = { file, name: file.replace(/\.ev3p$/i, ''), myBlock: files.has(file + '.mbxml') };
    try {
      e.program = parseProgram(file, text(files.get(file)!));
    } catch (err) {
      e.error = (err as Error).message;
    }
    proj.programs.push(e);
  }
  for (const n of names) {
    if (/\.ev3p(\.mbxml)?$/i.test(n) || n === 'Project.lvprojx') continue;
    if (/\.rsf$/i.test(n)) proj.sounds.push(n);
    else if (/\.rgf$/i.test(n)) proj.images.push(n);
    else proj.others.push(n);
  }
  return proj;
}

export function myBlockNames(p: Ev3Project): Set<string> {
  return new Set(p.programs.filter((e) => e.myBlock).map((e) => e.name));
}

export interface SupportStats {
  /** 블록 수(루프 조건 · 스위치 조건 포함) */
  total: number;
  supported: number;
  /** 미지원 블록 이름 → 개수 */
  missing: Map<string, number>;
}

/** 지원률 — 프로젝트 전체 또는 프로그램 하나 */
export function supportStats(p: Ev3Project, only?: ProgramEntry): SupportStats {
  const mine = myBlockNames(p);
  const s: SupportStats = { total: 0, supported: 0, missing: new Map() };
  for (const e of only ? [only] : p.programs) {
    if (!e.program) continue;
    for (const b of walkBlocks(e.program.root)) {
      const info = lookupBlock(b.target, mine);
      s.total++;
      if (info.supported) s.supported++;
      else s.missing.set(info.name, (s.missing.get(info.name) || 0) + 1);
    }
  }
  return s;
}
