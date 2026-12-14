// 실행하기 — 컴파일한 .rbf 와 쓰는 소리 · 그림 파일을 브릭의 ../prjs/<프로젝트>/ 에 보내고 실행
import type { Ev3Project, ProgramEntry } from '../ev3file/project';
import type { Brick } from './brick';

/**
 * 브릭 파일 이름 — 브릭 화면이 읽을 수 있는 글자만(그 밖은 _).
 * 한글처럼 다 바뀌는 이름은 서로 겹치지 않게 짧은 번호를 붙임.
 */
export function brickSafe(name: string): string {
  const n = name.normalize('NFC');
  const s = n
    .replace(/[^A-Za-z0-9 _\-.()]/g, '_')
    .replace(/^[.\s]+|[.\s]+$/g, '')
    .slice(0, 32);
  if (s === n) return s || 'program';
  let h = 0;
  for (const c of n) h = (h * 31 + c.codePointAt(0)!) >>> 0;
  const tag = (h % 0xffff).toString(16).padStart(4, '0');
  return (/[A-Za-z0-9]/.test(s) ? s.replace(/_+/g, '_').replace(/_$/, '') : 'program') + '_' + tag;
}

export interface RunPlan {
  folder: string;
  rbfPath: string;
  rbf: Uint8Array;
  files: { path: string; bytes: Uint8Array }[];
  /** 프로젝트에 없는 소리 · 그림 */
  missing: string[];
}

export function planRun(proj: Ev3Project, entry: ProgramEntry, rbf: Uint8Array, used: string[]): RunPlan {
  const folder = `../prjs/${brickSafe(proj.title)}/`;
  const files: RunPlan['files'] = [];
  const missing: string[] = [];
  const names = [...proj.files.keys()];
  for (const u of used) {
    const hit = names.find((n) => n.toLowerCase() === u.toLowerCase());
    // 소리 · 그림은 블록에 적힌 이름 그대로(펌웨어가 프로그램 폴더에서 찾음)
    if (hit) files.push({ path: folder + u, bytes: proj.files.get(hit)! });
    else missing.push(u);
  }
  return { folder, rbfPath: folder + brickSafe(entry.name) + '.rbf', rbf, files, missing };
}

export type RunStep = { k: 'stop' } | { k: 'send'; name: string; sent: number; total: number } | { k: 'start' };

/** 브릭에 보내고(run 이면) 실행 — run 이 false 면 다운로드만(브릭 메뉴에서 나중에 실행) */
export async function sendAndRun(b: Brick, plan: RunPlan, onStep?: (s: RunStep) => void, run = true): Promise<void> {
  // 돌고 있는 프로그램이 있으면 먼저 멈춤(같은 슬롯에 새로 올림)
  onStep?.({ k: 'stop' });
  await b.stopProgram();
  const all = [...plan.files, { path: plan.rbfPath, bytes: plan.rbf }];
  const total = all.reduce((s, f) => s + f.bytes.length, 0);
  let done = 0;
  for (const f of all) {
    const name = f.path.slice(plan.folder.length);
    await b.download(f.path, f.bytes, (sent) => onStep?.({ k: 'send', name, sent: done + sent, total }));
    done += f.bytes.length;
  }
  if (!run) return;
  onStep?.({ k: 'start' });
  await b.startProgram(plan.rbfPath);
}
