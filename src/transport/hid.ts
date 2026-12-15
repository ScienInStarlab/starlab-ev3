// USB — WebHID. LEGO VID 0x0694, EV3 PID 0x0005, 리포트 1024바이트(지시서 4장, 실제 기기로 확인할 것)
import { Framer } from './framer';
import { counterOf, TransportError, type Transport } from './types';
import { log } from './log';
import { L } from '../i18n';
import { Waiter } from './waiter';

export const EV3_VID = 0x0694;
export const EV3_PID = 0x0005;
export const HID_REPORT = 1024;

export async function connectUsb(): Promise<Transport> {
  const hid = navigator.hid;
  if (!hid) throw new TransportError(L('이 브라우저는 USB 연결(WebHID)을 지원하지 않아요. 크롬이나 엣지를 쓰세요.', 'This browser does not support USB connections (WebHID). Please use Chrome or Edge.'));
  const list = await hid.requestDevice({ filters: [{ vendorId: EV3_VID, productId: EV3_PID }] });
  const dev = list[0];
  if (!dev) throw new TransportError(L('브릭을 고르지 않았어요.', 'No brick was selected.'));
  if (!dev.opened) await dev.open();
  return usbTransport(dev, hid);
}

export function usbTransport(dev: HIDDevice, hid?: HID): Transport {
  const waiter = new Waiter();
  const framer = new Framer();
  waiter.ontimeout = () => framer.reset();
  let closed = false;

  const onReport = (e: HIDInputReportEvent) => {
    // 리포트는 1024바이트로 채워져 옴 — 앞 2바이트 크기만큼만 읽음
    const raw = new Uint8Array(e.data.buffer, e.data.byteOffset, e.data.byteLength);
    const len = raw[0] | (raw[1] << 8);
    if (len === 0 || len + 2 > raw.length) return;
    framer.reset();
    for (const m of framer.push(raw.slice(0, len + 2))) waiter.deliver(m);
  };
  dev.addEventListener('inputreport', onReport);

  const t: Transport = {
    kind: 'usb',
    async send(msg, timeoutMs = 3000) {
      if (closed) throw new TransportError(L('연결이 끊겼어요.', 'Disconnected.'));
      const p = waiter.expect(counterOf(msg), timeoutMs);
      await write(msg);
      return p;
    },
    async post(msg) {
      if (closed) throw new TransportError(L('연결이 끊겼어요.', 'Disconnected.'));
      await write(msg);
    },
    async close() {
      if (closed) return;
      closed = true;
      dev.removeEventListener('inputreport', onReport);
      hid?.removeEventListener('disconnect', onGone);
      waiter.failAll(new TransportError(L('연결을 끊었어요.', 'Connection closed.')));
      try {
        await dev.close();
      } catch {
        /* 이미 닫힘 */
      }
    },
  };

  async function write(msg: Uint8Array) {
    if (msg.length > HID_REPORT) throw new TransportError(L(`USB 로는 한 번에 ${HID_REPORT}바이트까지 보낼 수 있어요.`, `USB can send at most ${HID_REPORT} bytes at a time.`));
    const report = new Uint8Array(HID_REPORT);
    report.set(msg);
    await dev.sendReport(0, report);
  }

  const onGone = (e: HIDConnectionEvent) => {
    if (e.device !== dev) return;
    closed = true;
    log(L('USB 장치가 사라짐', 'USB device disappeared'), true);
    waiter.failAll(new TransportError(L('USB 케이블이 빠졌어요.', 'The USB cable was unplugged.')));
    t.onclose?.();
  };
  hid?.addEventListener('disconnect', onGone);
  return t;
}
