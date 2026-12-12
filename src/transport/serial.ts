// 블루투스 — Web Serial. macOS 에서 브릭을 먼저 페어링하면 시리얼 포트(EV3-SerialPort 등)로 잡힘
import { Framer } from './framer';
import { counterOf, TransportError, type Transport } from './types';
import { log } from './log';
import { Waiter } from './waiter';

/** 블루투스 시리얼 포트 프로필(SPP) */
export const SPP_UUID = '00001101-0000-1000-8000-00805f9b34fb';

export async function connectBluetooth(): Promise<Transport> {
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
  try {
    await port.open({ baudRate: 115200 });
  } catch (e) {
    throw new TransportError('포트를 열 수 없어요. 브릭이 켜져 있고 페어링됐는지, 다른 앱이 쓰고 있지 않은지 확인하세요. (' + (e as Error).message + ')');
  }
  return serialTransport(port);
}

export function serialTransport(port: SerialPort): Transport {
  const waiter = new Waiter();
  const framer = new Framer();
  waiter.ontimeout = () => framer.reset();
  let closed = false;
  let reader: ReadableStreamDefaultReader<Uint8Array> | null = null;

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
      if (closed) return;
      closed = true;
      waiter.failAll(new TransportError('연결을 끊었어요.'));
      try {
        await reader?.cancel();
      } catch {
        /* 무시 */
      }
      try {
        await port.close();
      } catch {
        /* 무시 */
      }
    },
  };

  async function write(msg: Uint8Array) {
    const w = port.writable?.getWriter();
    if (!w) throw new TransportError('포트에 쓸 수 없어요.');
    try {
      await w.write(msg);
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
          if (value) for (const m of framer.push(value)) waiter.deliver(m);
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
      t.onclose?.();
    }
  })();

  return t;
}
