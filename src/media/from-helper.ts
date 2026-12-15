// 맥 연결 도우미(1.0.2~)가 이 맥의 EV3 Lab 에서 읽어 주는 그림 · 소리 — 폴더를 고르지 않아도 됨.
// 도우미가 꺼져 있거나 예전 판이면 null (그때는 '📁 EV3 Lab에서 가져오기').
import { isMac, openSocket } from '../transport/helper';
import { mediaPut, type MediaItem, type MediaKind } from './library';

let tried = false;

function b64(s: string): Uint8Array {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** 도우미에게 받아 보관함에 넣음 — 넣은 수(못 받으면 null) */
export async function mediaFromHelper(force = false): Promise<number | null> {
  if (!isMac() || (tried && !force)) return null;
  tried = true;
  const ws = await openSocket(800);
  if (!ws) return null;
  try {
    const items = await new Promise<MediaItem[] | null>((ok) => {
      const got: MediaItem[] = [];
      let t = setTimeout(() => ok(null), 4000); // 예전 도우미는 대답이 없음
      ws.addEventListener('message', (e) => {
        if (typeof e.data !== 'string') return;
        let o: Record<string, unknown>;
        try {
          o = JSON.parse(e.data) as Record<string, unknown>;
        } catch {
          return;
        }
        if (o.op === 'media-file') {
          clearTimeout(t);
          t = setTimeout(() => ok(got.length ? got : null), 8000);
          const kind = o.kind === 'rsf' ? 'rsf' : o.kind === 'rgf' ? 'rgf' : null;
          if (kind) got.push({ kind: kind as MediaKind, cat: String(o.cat ?? ''), file: String(o.file ?? ''), bytes: b64(String(o.data ?? '')) });
        } else if (o.op === 'media-done') {
          clearTimeout(t);
          ok(got);
        }
      });
      ws.send(JSON.stringify({ op: 'media' }));
    });
    if (!items) return null;
    if (items.length) await mediaPut(items);
    return items.length;
  } finally {
    ws.close();
  }
}
