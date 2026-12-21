// 파이썬 글이 쓰는 소리 · 그림을 이 브라우저의 보관함에서 찾기 — 프로그램과 함께 보낼 것
import { mediaFromHelper } from '../media/from-helper';
import { mediaFind, mediaList } from '../media/library';
import type { PyMedia } from './compile';

/** SoundFile.GOOD_JOB 처럼 적은 이름은 'Good job' 도 찾아봄 */
export function findMedia(kind: 'rsf' | 'rgf', name: string): Uint8Array | undefined {
  return (mediaFind(kind, name) ?? mediaFind(kind, name.replace(/_/g, ' ')))?.bytes;
}

export interface Resolved {
  /** 글에 적힌 이름(확장자 포함) → 내용 */
  files: Map<string, Uint8Array>;
  missing: PyMedia[];
}
export async function resolveMedia(need: PyMedia[]): Promise<Resolved> {
  const look = (): Resolved => {
    const files = new Map<string, Uint8Array>();
    const missing: PyMedia[] = [];
    for (const m of need) {
      const b = findMedia(m.kind, m.name);
      if (b) files.set(`${m.name}.${m.kind}`, b);
      else if (!m.maybe) missing.push(m);
    }
    return { files, missing };
  };
  if (!need.length) return look();
  await mediaList();
  let r = look();
  // 보관함에 없으면 맥 연결 도우미에게 물어봄(방금 켰을 수도 있어 누를 때마다)
  if (r.missing.length && (await mediaFromHelper(true))) r = look();
  return r;
}
