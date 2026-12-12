// 지금 연결된 브릭 — 화면을 옮겨도(파일 보기 ↔ 브릭) 연결을 유지
import { Brick } from '../protocol/brick';
import { connectUsb } from '../transport/hid';
import { connectBluetooth } from '../transport/serial';
import { simTransport } from '../transport/sim';
import type { Transport, TransportKind } from '../transport/types';

let current: Brick | null = null;
const listeners = new Set<(b: Brick | null) => void>();

export function brick(): Brick | null {
  return current;
}

export function onBrick(fn: (b: Brick | null) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function set(b: Brick | null) {
  current = b;
  for (const fn of [...listeners]) fn(b);
}

export async function connect(kind: TransportKind): Promise<Brick> {
  await disconnect();
  const t: Transport = kind === 'usb' ? await connectUsb() : kind === 'bt' ? await connectBluetooth() : simTransport();
  const b = new Brick(t);
  t.onclose = () => {
    if (current === b) set(null);
  };
  try {
    await b.info(); // 정말 EV3 인지 한 번 물어봄
  } catch (e) {
    await t.close();
    throw e;
  }
  set(b);
  return b;
}

export async function disconnect(): Promise<void> {
  const b = current;
  if (!b) return;
  set(null);
  try {
    await b.motorStop('ABCD', false);
  } catch {
    /* 이미 끊김 */
  }
  await b.close();
}

export const KIND_KO: Record<TransportKind, string> = { usb: 'USB', bt: '블루투스', sim: '가상 브릭' };
