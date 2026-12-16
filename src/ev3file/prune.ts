// 저장할 때 안 쓰는 그림(.rgf) · 소리(.rsf) 빼기 — 어느 프로그램(내 블록 포함)의 화면 표시 · 소리 블록도
// 고르지 않은 파일은 .ev3 에 넣지 않고, Project.lvprojx 의 그 파일 줄도 지움.
// 확실하지 않으면(읽지 못한 프로그램 · 파일 이름 칸에 와이어) 그 종류는 모두 남김.
import { lookupBlock } from '../blocks/registry';
import { escapeName } from './edit';
import type { Ev3Project } from './project';
import { walkBlocks } from './program';

const dec = new TextDecoder();
const enc = new TextEncoder();

/** 블록에서 쓰는 파일 이름(소문자, 확장자 포함) — 종류마다 null 이면 '모두 남김' */
export function usedMedia(proj: Ev3Project): { rgf: Set<string> | null; rsf: Set<string> | null } {
  let rgf: Set<string> | null = new Set();
  let rsf: Set<string> | null = new Set();
  for (const e of proj.programs) {
    if (!e.program) return { rgf: null, rsf: null };
    for (const b of walkBlocks(e.program.root)) {
      const kind = /^DisplayFile/.test(b.target) ? 'rgf' : /^PlaySoundFile/.test(b.target) ? 'rsf' : null;
      if (!kind) continue;
      const id = kind === 'rgf' ? 'Filename' : 'Name';
      const t = b.terms.find((x) => x.id === id);
      if (t?.wire) {
        if (kind === 'rgf') rgf = null;
        else rsf = null;
        continue;
      }
      const v = t?.value ?? lookupBlock(b.target).def?.params.find((p) => p.name === id)?.default ?? '';
      const set = kind === 'rgf' ? rgf : rsf;
      if (set && v) set.add((v + '.' + kind).toLowerCase());
    }
  }
  return { rgf, rsf };
}

/** 저장할 파일들 — 안 쓰는 그림 · 소리를 뺀 것(빠진 이름도 돌려줌) */
export function filesForSave(proj: Ev3Project): { files: Map<string, Uint8Array>; dropped: string[] } {
  const used = usedMedia(proj);
  const dropped: string[] = [];
  for (const name of proj.files.keys()) {
    const m = /\.(rgf|rsf)$/i.exec(name);
    if (!m || name.includes('/')) continue;
    const set = m[1].toLowerCase() === 'rgf' ? used.rgf : used.rsf;
    if (set && !set.has(name.toLowerCase())) dropped.push(name);
  }
  if (!dropped.length) return { files: proj.files, dropped };
  const files = new Map(proj.files);
  for (const n of dropped) files.delete(n);
  const lv = files.get('Project.lvprojx');
  if (lv) {
    let t = dec.decode(lv);
    for (const n of dropped) {
      const q = escapeName(n).replace(/[\\^$.*+?()[\]{}|]/g, '\\$&');
      t = t.replace(new RegExp(`^[ \\t]*<DefinitionReference [^>]*Name="${q}"[^>]*/>[ \\t]*\\r?\\n`, 'm'), '');
      t = t.replace(new RegExp(`^[ \\t]*<Namespace Name="${q}">[\\s\\S]*?</Namespace>[ \\t]*\\r?\\n`, 'm'), '');
    }
    files.set('Project.lvprojx', enc.encode(t));
  }
  return { files, dropped };
}
