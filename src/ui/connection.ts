// 지금 연결된 브릭 — 화면을 옮겨도(파일 보기 ↔ 브릭) 연결을 유지
import { Brick, BrickError } from '../protocol/brick';
import { connectUsb } from '../transport/hid';
import { connectBluetooth } from '../transport/serial';
import { chooseBrick } from './helper-ui';
import { isMac, resumeHelper } from '../transport/helper';
import { simTransport } from '../transport/sim';
import { log, setDrop } from '../transport/log';
import { TransportError, type Transport, type TransportKind } from '../transport/types';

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

export async function connect(kind: TransportKind, ready?: Transport): Promise<Brick> {
  await disconnect();
  const t: Transport = ready ?? (kind === 'usb' ? await connectUsb() : kind === 'bt' ? await connectBluetooth(chooseBrick) : simTransport());
  const b = new Brick(t);
  t.onclose = () => {
    if (current !== b) return;
    setDrop(kind === 'bt' ? '블루투스 포트가 닫혔어요 (브릭이 꺼졌거나 멀어졌거나, 컴퓨터가 연결을 끊음)' : 'USB 케이블이 빠졌어요');
    set(null);
  };
  try {
    // 정말 EV3 인지 한 번 물어봄 — 이어받은 연결은 이미 맺어진 것이라 바로
    const info = ready ? await b.info() : await hello(b, kind);
    log(`${KIND_KO[kind]} 연결됨 · ${info.name} · 배터리 ${info.battery}%`);
  } catch (e) {
    log(`${KIND_KO[kind]} 연결 실패: ${(e as Error).message}`, true);
    await t.close();
    if (kind === 'bt' && e instanceof TransportError && /시간 초과/.test(e.message)) {
      if (isMac()) throw new TransportError('연결 도우미가 브릭과 블루투스 통로를 열었는데 브릭이 대답하지 않아요. 브릭을 껐다 켠 뒤 다시 해 보세요.');
      throw new TransportError(
        '블루투스 포트는 열렸는데 브릭이 대답하지 않아요. 브릭 화면 위쪽에 블루투스 표시(<>)가 있는지 보고, ' +
          '브릭을 껐다 켠 뒤 다시 해 보세요. 포트 목록에 브릭 이름이 든 항목이 둘이면(예: POP 과 cu.POP-SerialPort) 다른 쪽도 골라 보세요.',
      );
    }
    throw e;
  }
  set(b);
  return b;
}

/**
 * 첫 인사 — 블루투스는 포트가 열린 직후 브릭과의 링크를 맺는 몇 초 동안 보낸 말이 사라지기도 해서
 * 조금 기다렸다가 몇 번 다시 물음(USB · 가상 브릭은 한 번).
 */
async function hello(b: Brick, kind: TransportKind) {
  if (kind !== 'bt') return b.info();
  await new Promise((r) => setTimeout(r, 800));
  // 브릭까지 말이 가는지 — 대답이 없어도 '삐' 소리가 나면 보내기는 되는 것
  try {
    await b.beep();
    log('확인용 삐 소리를 보냄 — 브릭에서 소리가 났는지 들어 보세요');
    // 브릭은 앞 다이렉트 명령(소리)이 끝나기 전에 온 명령에 '실행 못 함'으로 대답함 — 잠깐 기다림
    await new Promise((r) => setTimeout(r, 400));
  } catch {
    /* 무시 */
  }
  const waits = [3000, 4000, 6000, 8000];
  let last: unknown;
  for (let i = 0; i < waits.length; i++) {
    try {
      const info = await b.info(waits[i]);
      if (i) log(`블루투스 첫 응답 (${i + 1}번째 물음)`);
      return info;
    } catch (e) {
      last = e;
      if (e instanceof BrickError) {
        // 브릭이 바빠서 거절 — 조금 뒤 다시
        log(`브릭이 아직 바빠요 — 다시 물어봄 ${i + 1}/${waits.length}`, true);
        await new Promise((r) => setTimeout(r, 500));
        continue;
      }
      if (!(e instanceof TransportError) || !/시간 초과/.test(e.message)) throw e;
      log(`블루투스 응답 기다림 ${i + 1}/${waits.length}`, true);
    }
  }
  throw last;
}

/** 페이지를 열 때 — 맥 연결 도우미가 붙잡아 둔 블루투스 연결이 있으면 저절로 이어받음 */
export async function resume(): Promise<Brick | null> {
  if (current) return null;
  const t = await resumeHelper();
  if (!t || current) {
    await t?.close();
    return null;
  }
  try {
    return await connect('bt', t);
  } catch (e) {
    log(`이어받은 연결로 브릭에 묻지 못함: ${(e as Error).message}`, true);
    return null;
  }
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
