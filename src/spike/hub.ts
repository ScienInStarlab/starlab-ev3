// 스파이크 프라임 허브 하나 — USB(Web Serial) 또는 블루투스(Web Bluetooth)
// 허브마다 이 객체를 하나씩 만들어 두 대 이상을 동시에 따로 다룬다.
import { FrameReader, MSG, crc32, crcPadded, cstrAt, pack, parseDevices, parseInfo, req, type DeviceState, type HubInfo } from './protocol';

export const SPIKE_SERVICE = '0000fd02-0000-1000-8000-00805f9b34fb';
const RX_CHAR = '0000fd02-0001-1000-8000-00805f9b34fb'; // 허브가 받는 쪽 (우리가 씀)
const TX_CHAR = '0000fd02-0002-1000-8000-00805f9b34fb'; // 허브가 보내는 쪽 (알림)
/** LEGO USB 회사 번호 */
export const LEGO_VID = 0x0694;

export type Via = 'usb' | 'ble';

interface Link {
  write(frame: Uint8Array, packet: number): Promise<void>;
  /** 틀 없이 그대로 보냄 (USB REPL 제어 글자) */
  raw?(b: Uint8Array): Promise<void>;
  close(): Promise<void>;
}

// Web Bluetooth 중 쓰는 부분만 (외부 타입 패키지 없이)
interface BtChar extends EventTarget {
  value?: DataView;
  startNotifications(): Promise<BtChar>;
  writeValueWithoutResponse(v: BufferSource): Promise<void>;
}
interface BtDevice extends EventTarget {
  name?: string;
  gatt?: { connected: boolean; connect(): Promise<{ getPrimaryService(u: string): Promise<{ getCharacteristic(u: string): Promise<BtChar> }> }>; disconnect(): void };
}
interface Bt {
  requestDevice(o: { filters: { services: string[] }[]; optionalServices?: string[] }): Promise<BtDevice>;
}

export function spikeSupport(): { usb: boolean; ble: boolean; secure: boolean } {
  const n = navigator as Navigator & { bluetooth?: Bt };
  return { usb: !!n.serial, ble: !!n.bluetooth, secure: !!window.isSecureContext };
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

type Waiter = { type: number; ok: (m: Uint8Array) => void; no: (e: Error) => void; t: ReturnType<typeof setTimeout> };

export interface HubEvents {
  onConsole?(text: string): void;
  onDevices?(st: DeviceState): void;
  /** 프로그램이 시작(false) · 멈춤(true) */
  onProgram?(stopped: boolean): void;
  onClose?(): void;
  /** 받은 · 보낸 메시지 기록 (진단) */
  onLog?(dir: '>' | '<', msg: Uint8Array): void;
}

/** 허브 주소를 읽는 짧은 프로그램을 잠깐 넣는 칸 */
export const MAC_SLOT = 18;

export class SpikeHub {
  via: Via | null = null;
  name = '';
  info: HubInfo | null = null;
  devices: DeviceState = { ports: {} };
  private link: Link | null = null;
  private waiters: Waiter[] = [];
  private queue: Promise<unknown> = Promise.resolve();
  private reader = new FrameReader((m) => this.onMessage(m));
  private consoleBuf = '';
  // 한글이 메시지 둘로 잘려 와도 깨지지 않게
  private td = new TextDecoder();

  constructor(public ev: HubEvents = {}) {}

  get connected(): boolean {
    return !!this.link;
  }

  /** USB — 크롬이 포트 고르기 창을 띄움 (사용자가 누른 단추 안에서 불러야 함) */
  async connectUsb(): Promise<void> {
    const serial = navigator.serial;
    if (!serial) throw new Error('Web Serial');
    const port = await serial.requestPort({ filters: [{ usbVendorId: LEGO_VID }] });
    this.fresh();
    await port.open({ baudRate: 115200 });
    const reader = port.readable!.getReader();
    const writer = port.writable!.getWriter();
    let alive = true;
    // 케이블을 뽑으면 — '끊기'를 누른 것과 똑같이 잠금 · 포트를 다 풀어 줌 (안 하면 다음 연결이 막힘)
    const gone = async () => {
      if (!alive) return;
      alive = false;
      serial.removeEventListener?.('disconnect', onUnplug);
      try { await reader.cancel(); } catch { /* 이미 닫힘 */ }
      try { reader.releaseLock(); } catch { /* 이미 풀림 */ }
      try { writer.releaseLock(); } catch { /* 이미 풀림 */ }
      await port.close().catch(() => {});
      if (this.via === 'usb') this.closed();
    };
    const onUnplug = (e: Event) => { if ((e as Event & { target: unknown }).target === port || (e as unknown as { port?: unknown }).port === port) void gone(); };
    serial.addEventListener?.('disconnect', onUnplug);
    port.addEventListener?.('disconnect', () => void gone());
    void (async () => {
      try {
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          if (value) this.reader.push(value);
        }
      } catch {
        // 케이블을 뽑음
      }
      if (alive) void gone();
    })();
    this.link = {
      // USB 도 한 번에 크게 쓰면 허브가 버림 — 512바이트씩 5ms 간격 (coderobots.ai 실제 허브 시험)
      write: async (f, packet) => {
        const n = Math.min(packet, 512);
        for (let i = 0; i < f.length; i += n) {
          if (i) await sleep(5);
          await writer.write(f.slice(i, i + n));
        }
      },
      raw: (b) => writer.write(b),
      close: async () => {
        if (!alive) return;
        alive = false;
        serial.removeEventListener?.('disconnect', onUnplug);
        try { await reader.cancel(); } catch { /* 이미 닫힘 */ }
        try { reader.releaseLock(); } catch { /* 이미 풀림 */ }
        try { writer.releaseLock(); } catch { /* 이미 풀림 */ }
        await port.close().catch(() => {});
      },
    };
    this.via = 'usb';
    await this.hello(true);
  }

  /** 블루투스 — 허브 가운데 단추 옆 블루투스 단추를 눌러 깜박이게 한 뒤 */
  async connectBle(): Promise<void> {
    const bt = (navigator as Navigator & { bluetooth?: Bt }).bluetooth;
    if (!bt) throw new Error('Web Bluetooth');
    const dev = await bt.requestDevice({ filters: [{ services: [SPIKE_SERVICE] }] });
    // 답이 없으면 한 번 끊고 다시 붙어 봄 (USB 를 막 뽑은 허브가 한동안 블루투스에 답을 못 하는 일이 있었음)
    for (let tryNo = 0; ; tryNo++) {
      try {
        await this.bleOpen(dev, tryNo > 0);
        return;
      } catch (e) {
        try { dev.gatt?.disconnect(); } catch { /* 이미 끊김 */ }
        if (tryNo >= 1 || /cancel/i.test((e as Error).message)) throw e;
        await sleep(1200);
      }
    }
  }

  private async bleOpen(dev: BtDevice, again: boolean): Promise<void> {
    this.fresh();
    const server = await dev.gatt!.connect();
    const svc = await server.getPrimaryService(SPIKE_SERVICE);
    const rx = await svc.getCharacteristic(RX_CHAR);
    const tx = await svc.getCharacteristic(TX_CHAR);
    const onNote = () => {
      const v = tx.value;
      if (v) this.reader.push(new Uint8Array(v.buffer, v.byteOffset, v.byteLength));
    };
    tx.addEventListener('characteristicvaluechanged', onNote);
    await tx.startNotifications();
    let alive = true;
    const onGone = () => { if (alive) { alive = false; tx.removeEventListener('characteristicvaluechanged', onNote); this.closed(); } };
    dev.addEventListener('gattserverdisconnected', onGone);
    this.link = {
      write: async (f, packet) => {
        for (let i = 0; i < f.length; i += packet) await rx.writeValueWithoutResponse(f.slice(i, i + packet));
      },
      close: async () => {
        alive = false;
        dev.removeEventListener('gattserverdisconnected', onGone);
        tx.removeEventListener('characteristicvaluechanged', onNote);
        try { dev.gatt?.disconnect(); } catch { /* 이미 끊김 */ }
      },
    };
    this.via = 'ble';
    this.name = dev.name ?? '';
    await this.hello(false, again);
  }

  /** 새로 연결하기 전 — 앞 연결에서 남은 것을 모두 비움 */
  private fresh(): void {
    for (const w of this.waiters.splice(0)) {
      clearTimeout(w.t);
      w.no(new Error('disconnected'));
    }
    this.queue = Promise.resolve();
    this.reader.reset();
    this.consoleBuf = '';
    this.td = new TextDecoder();
  }

  async disconnect(): Promise<void> {
    const l = this.link;
    if (!l) return;
    this.pollOn = false;
    try { await this.send(req.deviceNotify(0)); } catch { /* 이미 끊김 */ }
    this.link = null;
    await l.close();
    this.closed();
  }

  /** 정보 요청을 몇 번 되풀이 (허브가 막 켜졌거나 다시 시작하는 중일 때) */
  private async infoRetry(totalMs: number): Promise<Uint8Array | null> {
    const end = Date.now() + totalMs;
    while (Date.now() < end) {
      this.reader.reset();
      await this.link?.raw?.(new Uint8Array([0x02])); // 반쯤 받은 틀을 허브 쪽에서도 끝냄
      const m = await this.ask(req.info(), MSG.InfoResponse, 400).catch(() => null);
      if (m) return m;
    }
    return null;
  }

  /** 연결 직후 — 문서대로 정보 요청이 먼저.
   *  USB 는 허브가 MicroPython REPL(글자) 상태로 있을 수 있음 → Ctrl-C · Ctrl-D 로 다시 시작시켜 LEGO 프로토콜로 */
  private async hello(usb = false, again = false): Promise<void> {
    try {
      if (!usb) {
        // 허브가 앞(USB) 연결로 장치 알림을 계속 내보내고 있으면 먼저 멈춤 — 답은 기다리지 않음
        await this.send(req.deviceNotify(0)).catch(() => {});
        await sleep(again ? 600 : 250);
      }
      let m = await this.infoRetry(usb ? 1600 : again ? 6000 : 4000);
      if (!m && usb && this.link?.raw) {
        await this.link.raw(new Uint8Array([0x03])); // Ctrl-C: 돌던 것 멈춤
        await sleep(150);
        await this.link.raw(new Uint8Array([0x04])); // Ctrl-D: 다시 시작 → LEGO 프로토콜
        await sleep(1500); // 다시 시작해서 대답하기까지 1.5~2초
        m = await this.infoRetry(6000);
      }
      if (!m) throw new Error(usb
        ? 'no answer over USB — unplug and plug the cable in again, then retry'
        : 'no answer from the hub over Bluetooth — turn the hub off and on, press its Bluetooth button, then retry');
      this.info = parseInfo(m);
      const n = await this.ask(req.hubName(), MSG.GetHubNameResponse, 2000).catch(() => null);
      if (n) this.name = cstrAt(n, 1) || this.name;
      if (usb) this.startPoll();
      else await this.ask(req.deviceNotify(250), MSG.DeviceNotificationResponse, 2000).catch(() => null);
    } catch (e) {
      await this.disconnect();
      throw e;
    }
  }

  /** USB 는 장치 알림을 계속 켜 두지 않고 잠깐씩 켰다 끔 —
   *  알림을 켠 채 케이블을 뽑으면 허브가 USB 로 보내려다 멈춰 블루투스에 답을 못 했음 ('끊기'를 누르면 괜찮았던 까닭) */
  private pollOn = false;
  private noteWait: (() => void) | null = null;
  private startPoll(): void {
    if (this.pollOn) return;
    this.pollOn = true;
    const link = this.link;
    void (async () => {
      while (this.pollOn && this.link === link && this.link) {
        try {
          const got = new Promise<void>((ok) => { this.noteWait = ok; setTimeout(ok, 400); });
          await this.ask(req.deviceNotify(50), MSG.DeviceNotificationResponse, 1500);
          await got;
          this.noteWait = null;
          await this.ask(req.deviceNotify(0), MSG.DeviceNotificationResponse, 1500);
        } catch { /* 끊김 · 바쁨 — 다음 차례에 */ }
        await sleep(350);
      }
      this.pollOn = false;
    })();
  }

  private closed(): void {
    this.pollOn = false;
    this.noteWait = null;
    this.link = null;
    for (const w of this.waiters.splice(0)) {
      clearTimeout(w.t);
      w.no(new Error('disconnected'));
    }
    this.info = null;
    this.devices = { ports: {} };
    this.ev.onClose?.();
  }

  private onMessage(m: Uint8Array): void {
    this.ev.onLog?.('<', m);
    const t = m[0];
    const i = this.waiters.findIndex((w) => w.type === t);
    if (i >= 0) {
      const [w] = this.waiters.splice(i, 1);
      clearTimeout(w.t);
      w.ok(m);
      return;
    }
    if (t === MSG.ConsoleNotification) {
      // 콘솔 글은 조각으로 옴 — 줄 끝에서 끊어 보냄
      let e = 1;
      while (e < m.length && m[e] !== 0) e++;
      this.consoleBuf += this.td.decode(m.subarray(1, e), { stream: true });
      const k = this.consoleBuf.lastIndexOf('\n');
      if (k >= 0) {
        let text = this.consoleBuf.slice(0, k + 1);
        this.consoleBuf = this.consoleBuf.slice(k + 1);
        // 주소 읽기 줄은 가로채고 콘솔에는 안 보임
        const mac = /CBMAC ([0-9A-F:]{17})/.exec(text);
        if (mac) {
          this.macWait?.(mac[1]);
          text = text.replace(/.*CBMAC [0-9A-F:]{17}.*\n?/g, '');
        }
        if (text) this.ev.onConsole?.(text);
      }
    } else if (t === MSG.DeviceNotification) {
      this.noteWait?.();
      this.devices = parseDevices(m);
      this.ev.onDevices?.(this.devices);
    } else if (t === MSG.ProgramFlowNotification) {
      if (this.consoleBuf) {
        this.ev.onConsole?.(this.consoleBuf + '\n');
        this.consoleBuf = '';
      }
      this.ev.onProgram?.(m[1] === 1);
    }
  }

  private send(msg: Uint8Array): Promise<void> {
    if (!this.link) return Promise.reject(new Error('not connected'));
    this.ev.onLog?.('>', msg);
    const f = pack(msg);
    return this.link.write(f, this.info?.maxPacket || f.length);
  }

  /** 보내고 답(type)을 기다림 — 한 번에 하나씩 차례로 */
  private ask(msg: Uint8Array, type: number, ms = 5000): Promise<Uint8Array> {
    const run = () =>
      new Promise<Uint8Array>((ok, no) => {
        const w: Waiter = { type, ok, no, t: setTimeout(() => { this.waiters.splice(this.waiters.indexOf(w), 1); no(new Error('timeout')); }, ms) };
        this.waiters.push(w);
        this.send(msg).catch((e: Error) => {
          clearTimeout(w.t);
          this.waiters.splice(this.waiters.indexOf(w), 1);
          no(e);
        });
      });
    const p = this.queue.then(run, run);
    this.queue = p.catch(() => {});
    return p;
  }

  private static okStatus(m: Uint8Array, what: string): void {
    if (m[1] !== 0) throw new Error(`${what}: NACK`);
  }

  /** 파이썬 프로그램을 슬롯(0~19)에 올림 — 허브 MicroPython 이 그대로 돌림(LEGO 문법) */
  async upload(src: string, slot: number, progress?: (done: number, all: number) => void, extra: { name: string; data: Uint8Array }[] = []): Promise<void> {
    if (!this.info) throw new Error('not connected');
    SpikeHub.okStatus(await this.ask(req.clearSlot(slot), MSG.ClearSlotResponse), 'clear slot');
    // 함께 쓰는 파일(예: 통신 모듈) 먼저, 프로그램은 마지막에
    for (const f of extra) await this.putFile(f.name, f.data, slot);
    await this.putFile('program.py', new TextEncoder().encode(src), slot, progress);
  }

  /** 슬롯 폴더에 파일 하나 (슬롯은 비우지 않음) */
  async putFile(name: string, data: Uint8Array, slot: number, progress?: (done: number, all: number) => void): Promise<void> {
    if (!this.info) throw new Error('not connected');
    SpikeHub.okStatus(await this.ask(req.startUpload(name, slot, crcPadded(data)), MSG.StartFileUploadResponse), 'start upload');
    // 조각은 4바이트 배수로 (마지막 조각만 0 채워 CRC)
    const max = Math.max(4, (this.info.maxChunk || 512) & ~3);
    let running = 0;
    for (let i = 0; i < data.length; i += max) {
      const part = data.subarray(i, i + max);
      running = i + max >= data.length ? crcPadded(part, running) : crc32(part, running);
      SpikeHub.okStatus(await this.ask(req.chunk(running, part), MSG.TransferChunkResponse), 'transfer');
      progress?.(Math.min(i + max, data.length), data.length);
    }
  }

  /** 이 허브의 블루투스 주소 — 브라우저는 알려 주지 않아서 칸 18 에 짧은 프로그램을 넣어 허브에게 물음 (허브 이름마다 기억) */
  mac = '';
  private macWait: ((m: string) => void) | null = null;
  private macBusy: Promise<string> | null = null;
  readMac(): Promise<string> {
    // 한 연결에 한 번만 (두 번 눌려도 같은 일을 기다림)
    if (!this.macBusy) this.macBusy = this.readMacOnce().finally(() => (this.macBusy = null));
    return this.macBusy;
  }
  private async readMacOnce(): Promise<string> {
    const key = `spike.mac.${this.name}`;
    try {
      const k = this.name && localStorage.getItem(key);
      if (k) return (this.mac = k);
    } catch { /* 저장소 없음 */ }
    const src = "import ubluetooth\nm = ubluetooth.BLE().config('mac')\nm = m[1] if isinstance(m, tuple) else m\nprint('CBMAC', ':'.join('%02X' % b for b in m))\n";
    const got = new Promise<string>((ok, no) => {
      const t = setTimeout(() => { this.macWait = null; no(new Error('no answer')); }, 6000);
      this.macWait = (m) => { clearTimeout(t); this.macWait = null; ok(m); };
    });
    // 칸 18 에서 — 칸 19 는 허브끼리 통신의 메시지 자리라 겹치지 않게. 다 읽으면 비움
    await this.upload(src, MAC_SLOT);
    await this.run(MAC_SLOT);
    try {
      this.mac = await got;
    } finally {
      await new Promise((r) => setTimeout(r, 300));
      await this.ask(req.clearSlot(MAC_SLOT), MSG.ClearSlotResponse).catch(() => undefined);
    }
    try { if (this.name) localStorage.setItem(key, this.mac); } catch { /* 저장소 없음 */ }
    return this.mac;
  }

  async run(slot: number): Promise<void> {
    SpikeHub.okStatus(await this.ask(req.program(false, slot), MSG.ProgramFlowResponse), 'start');
  }

  async stop(slot: number): Promise<void> {
    SpikeHub.okStatus(await this.ask(req.program(true, slot), MSG.ProgramFlowResponse), 'stop');
  }
}
