// 지금 연결된 브릭 — 화면을 옮겨도(파일 보기 ↔ 브릭) 연결을 유지
import { Brick } from '../protocol/brick';
import { connectUsb } from '../transport/hid';
import { connectBluetooth } from '../transport/serial';
import { simTransport } from '../transport/sim';
import { log, setDrop } from '../transport/log';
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
    if (current !== b) return;
    setDrop(kind === 'bt' ? '블루투스 포트가 닫혔어요 (브릭이 꺼졌거나 멀어졌거나, 컴퓨터가 연결을 끊음)' : 'USB 케이블이 빠졌어요');
    set(null);
  };
  try {
    const info = await b.info(); // 정말 EV3 인지 한 번 물어봄
    log(`${KIND_KO[kind]} 연결됨 · ${info.name} · 배터리 ${info.battery}%`);
  } catch (e) {
    log(`${KIND_KO[kind]} 연결 실패: ${(e as Error).message}`, true);
    await t.close();
    throw e;
  }
  set(b);
  return b;
}

/** why 가 있으면 저절로 끊은 것(이유를 남김), 없으면 사용자가 끊음 */
export async function disconnect(why?: string): Promise<void> {
  const b = current;
  if (!b) return;
  if (why) setDrop(why);
  else log('연결 끊기 (사용자)');
  set(null);
  try {
    await b.motorStop('ABCD', false);
  } catch {
    /* 이미 끊김 */
  }
  await b.close();
}

export const KIND_KO: Record<TransportKind, string> = { usb: 'USB', bt: '블루투스', sim: '가상 브릭' };
