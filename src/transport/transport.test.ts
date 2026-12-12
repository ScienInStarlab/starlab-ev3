import { describe, expect, it } from 'vitest';
import { Framer } from './framer';
import { serialTransport } from './serial';
import { logLines } from './log';

describe('메시지 자르기 — 어긋났을 때 다시 맞춤', () => {
  it('앞에 쓰레기 바이트가 있어도 다음 메시지를 찾음', () => {
    const f = new Framer();
    const out = f.push(Uint8Array.from([0xff, 0xff, 0x00, 0x03, 0x00, 0x07, 0x00, 0x02]));
    expect(out.map((m) => Array.from(m))).toEqual([[0x03, 0x00, 0x07, 0x00, 0x02]]);
    expect(f.dropped).toBeGreaterThan(0);
  });
});

/** 읽다가 한 번 오류(BufferOverrunError)를 내고, 다시 읽으면 되는 가짜 포트 */
function fakePort(replyAfterError: Uint8Array) {
  let gen = 0;
  let cur: ReadableStream<Uint8Array> | null = null;
  const writes: Uint8Array[] = [];
  let pending: ((m: Uint8Array) => void) | null = null;
  const make = () => {
    gen++;
    const g = gen;
    cur = new ReadableStream<Uint8Array>({
      start(c) {
        if (g === 1) {
          const e = new Error('overrun');
          e.name = 'BufferOverrunError';
          // 오류가 나면 실제 Web Serial 처럼 새 readable 을 준비
          setTimeout(() => { make(); c.error(e); }, 5);
        } else pending = (m) => c.enqueue(m);
      },
    });
  };
  make();
  const port = {
    get readable() {
      return cur;
    },
    writable: new WritableStream<Uint8Array>({
      write(m) {
        writes.push(m);
        setTimeout(() => pending?.(replyAfterError), 20);
      },
    }),
    async open() {},
    async close() {},
    getInfo: () => ({}),
  };
  return { port: port as unknown as SerialPort, writes };
}

describe('블루투스 읽기', () => {
  it('다시 읽으면 되는 오류 뒤에도 연결을 유지하고 응답을 받음', async () => {
    const reply = Uint8Array.from([0x03, 0x00, 0x01, 0x00, 0x02]);
    const { port } = fakePort(reply);
    const t = serialTransport(port);
    let closedEvent = false;
    t.onclose = () => (closedEvent = true);
    await new Promise((r) => setTimeout(r, 30)); // 첫 reader 의 오류가 지나가게
    const r = await t.send(Uint8Array.from([0x05, 0x00, 0x01, 0x00, 0x00, 0x00, 0x00]), 1000);
    expect(Array.from(r)).toEqual(Array.from(reply));
    expect(closedEvent).toBe(false);
    expect(logLines().some((l) => /BufferOverrunError/.test(l.text))).toBe(true);
    await t.close();
  });
});
