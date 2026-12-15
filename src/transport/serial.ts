// 블루투스 — Web Serial. macOS 에서 브릭을 먼저 페어링하면 시리얼 포트(EV3-SerialPort 등)로 잡힘
import { Framer } from './framer';
import { counterOf, TransportError, type Transport } from './types';
import { log } from './log';
import { Waiter } from './waiter';
import { connectHelper, isMac, type HelperDevice } from './helper';

/** 블루투스 시리얼 포트 프로필(SPP) */
export const SPP_UUID = '00001101-0000-1000-8000-00805f9b34fb';

export async function connectBluetooth(choose?: (devs: HelperDevice[], last: string | null) => Promise<HelperDevice | null>): Promise<Transport> {
  // 맥: 크롬 Web Serial 로는 EV3 와 데이터가 오가지 않아 연결 도우미로
  if (isMac() && choose) return connectHelper(choose);
  const serial = navigator.serial;
  if (!serial) throw new TransportError('이 브라우저는 블루투스 연결(Web Serial)을 지원하지 않아요. 크롬이나 엣지를 쓰세요.');
  let port: SerialPort;
  try {
    // 블루투스 RFCOMM 포트도 목록에 보이게
    port = await serial.requestPort({ allowedBluetoothServiceClassIds: [SPP_UUID] });
  } catch (e) {
    if ((e as Error).name === 'NotFoundError') throw new TransportError('포트를 고르지 않았어요.');
    throw e;
  }
  const info = port.getInfo?.() ?? {};
  log(info.bluetoothServiceClassId ? `고른 포트: 블루투스 기기 (${String(info.bluetoothServiceClassId)})` : '고른 포트: 시리얼 포트(cu.…)');
  await openWithRetry(port);
  // 맥의 cu.… 블루투스 포트는 '준비됨' 신호(DTR · RTS)가 켜져야 데이터가 흐르기도 함
  try {
    await port.setSignals?.({ dataTerminalReady: true, requestToSend: true });
    log('준비 신호(DTR · RTS) 켬');
  } catch (e) {
    log(`준비 신호를 켜지 못함: ${(e as Error).message}`, true);
  }
  log('블루투스 포트 열림 — 브릭에게 물어봄');
  return serialTransport(port);
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * 포트 열기 — 맥 블루투스는 브릭과 연결을 맺는 데 실패했다가 다음 번에 열리는 일이 잦아 몇 번 다시 시도.
 * 앞 연결이 포트를 쥐고 있으면 먼저 닫음.
 */
export async function openWithRetry(port: SerialPort, tries = 3, gapMs = 1500): Promise<void> {
  if (port.readable || port.writable) {
    log('앞 연결이 쥐고 있던 포트를 닫음');
    try {
      await port.close();
    } catch {
      /* 무시 */
    }
  }
  let last: Error | null = null;
  for (let i = 1; i <= tries; i++) {
    try {
      await port.open({ baudRate: 115200 });
      if (i > 1) log(`포트 열림 (${i}번째 시도)`);
      return;
    } catch (e) {
      last = e as Error;
      log(`포트 열기 실패 ${i}/${tries}: ${last.name} ${last.message}`, true);
      if (last.name === 'InvalidStateError') {
        // 이미 열려 있음 — 닫고 다시
        try {
          await port.close();
        } catch {
          /* 무시 */
        }
      }
      if (i < tries) await wait(gapMs * i);
    }
  }
  throw new TransportError(
    '블루투스 포트를 열 수 없어요. EV3 는 블루투스 연결을 한 번에 하나만 받아요 — ' +
      '컴퓨터의 블루투스 설정에서 브릭이 \'연결됨\'이면 그 연결을 먼저 끊고(기기 지우기 말고 \'연결 끊기\'), ' +
      '브릭 화면 위 왼쪽의 블루투스 표시가 <> 가 아닌지 확인한 뒤 다시 해 보세요. ' +
      'EV3 Lab · EV3 Classroom 이나 다른 탭이 브릭에 연결돼 있어도 안 돼요. ' +
      '목록에 브릭 이름이 든 항목이 둘이면(예: POP 과 cu.POP-SerialPort) 다른 쪽도 골라 보세요. (' + (last?.message ?? '') + ')',
  );
}

export function serialTransport(port: SerialPort): Transport {
  const waiter = new Waiter();
  const framer = new Framer();
  let got = 0;
  let sent = 0;
  waiter.ontimeout = () => {
    // 끊김 원인 찾기 — 보낸 것 · 받은 것 · 버린 것
    log(`블루투스 기록: 보낸 메시지 ${sent}개 · 받은 바이트 ${got} · 맞추느라 버린 바이트 ${framer.dropped}`, got === 0);
    framer.reset();
  };
  let closed = false;
  let released = false;
  let reader: ReadableStreamDefaultReader<Uint8Array> | null = null;

  /** 포트를 놓아 줌 — 안 하면 다시 연결할 때 '열 수 없음' */
  async function release() {
    if (released) return;
    released = true;
    try {
      await reader?.cancel();
    } catch {
      /* 무시 */
    }
    try {
      await port.close();
    } catch {
      /* 이미 닫힘 */
    }
  }

  const t: Transport = {
    kind: 'bt',
    async send(msg, timeoutMs = 4000) {
      if (closed) throw new TransportError('연결이 끊겼어요.');
      const p = waiter.expect(counterOf(msg), timeoutMs);
      await write(msg);
      return p;
    },
    async post(msg) {
      if (closed) throw new TransportError('연결이 끊겼어요.');
      await write(msg);
    },
    async close() {
      if (!closed) {
        closed = true;
        waiter.failAll(new TransportError('연결을 끊었어요.'));
      }
      await release();
    },
  };

  async function write(msg: Uint8Array) {
    const w = port.writable?.getWriter();
    if (!w) throw new TransportError('포트에 쓸 수 없어요.');
    try {
      await w.write(msg);
      sent++;
    } finally {
      w.releaseLock();
    }
  }

  // 읽기 — Web Serial 은 읽다가 BufferOverrun · Framing · Parity · Break 같은 '다시 읽으면 되는' 오류가 날 수 있음.
  // 그때 port.readable 이 남아 있으면 새 reader 로 이어 읽고, readable 이 없어졌을 때만 끊김으로 봄.
  (async () => {
    let why = '블루투스 연결이 끊겼어요.';
    while (!closed && port.readable) {
      reader = port.readable.getReader();
      try {
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          if (value) {
            if (!got) log(`블루투스 첫 바이트 받음 (${value.length}바이트)`);
            got += value.length;
            for (const m of framer.push(value)) waiter.deliver(m);
          }
        }
      } catch (e) {
        const err = e as Error;
        log(`블루투스 읽기 오류 ${err.name}: ${err.message}`, true);
        why = `블루투스 연결이 끊겼어요 (${err.name})`;
        framer.reset(); // 받던 메시지 조각은 버리고 새로
      } finally {
        reader.releaseLock();
      }
    }
    if (!closed) {
      closed = true;
      waiter.failAll(new TransportError(why));
      await release(); // 끊겼을 때도 포트를 놓아 줘야 다시 열림
      t.onclose?.();
    }
  })();

  return t;
}
