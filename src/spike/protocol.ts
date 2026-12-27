// 스파이크 프라임 (공식 SPIKE App 3 펌웨어) 통신 — LEGO 공개 프로토콜
// https://lego.github.io/spike-prime-docs/ — 펌웨어를 바꾸지 않는다.
// 한 메시지 = COBS(0x00 · 0x01 · 0x02 를 피함) → 모든 바이트 XOR 0x03 → 끝에 0x02.

const DELIM = 0x02;
const XOR = 0x03;
const MAX_BLOCK = 84;
const NO_DELIM = 0xff;

/** COBS 부호화 (문서 encoding.html 의 알고리즘 그대로) */
export function cobsEncode(data: Uint8Array): Uint8Array {
  const buf: number[] = [];
  let codeIndex = 0;
  let block = 0;
  const begin = () => {
    codeIndex = buf.length;
    buf.push(NO_DELIM);
    block = 1;
  };
  begin();
  for (const b of data) {
    if (b > DELIM) {
      buf.push(b);
      block++;
    }
    if (b <= DELIM || block > MAX_BLOCK) {
      if (b <= DELIM) buf[codeIndex] = b * MAX_BLOCK + block + 2;
      begin();
    }
  }
  buf[codeIndex] = block + 2;
  return Uint8Array.from(buf);
}

/** COBS 풀기 */
export function cobsDecode(data: Uint8Array): Uint8Array {
  const out: number[] = [];
  const unescape = (code: number): [number | null, number] => {
    if (code === 0xff) return [null, MAX_BLOCK + 1];
    let value: number | null = Math.floor((code - 2) / MAX_BLOCK);
    let block = (code - 2) % MAX_BLOCK;
    if (block === 0) {
      block = MAX_BLOCK;
      value -= 1;
    }
    return [value, block];
  };
  if (!data.length) return new Uint8Array(0);
  let [value, block] = unescape(data[0]);
  for (let i = 1; i < data.length; i++) {
    const b = data[i];
    block -= 1;
    if (block > 0) {
      out.push(b);
      continue;
    }
    if (value !== null) out.push(value);
    [value, block] = unescape(b);
  }
  return Uint8Array.from(out);
}

/** 보낼 틀: COBS → XOR 3 → 끝 0x02 */
export function pack(msg: Uint8Array): Uint8Array {
  const enc = cobsEncode(msg);
  const out = new Uint8Array(enc.length + 1);
  for (let i = 0; i < enc.length; i++) out[i] = enc[i] ^ XOR;
  out[enc.length] = DELIM;
  return out;
}

/** 받은 틀(끝 0x02 포함 또는 빼고) → 메시지 */
export function unpack(frame: Uint8Array): Uint8Array {
  let s = 0;
  let e = frame.length;
  if (frame[0] === 0x01) s = 1;
  if (frame[e - 1] === DELIM) e -= 1;
  const x = new Uint8Array(e - s);
  for (let i = s; i < e; i++) x[i - s] = frame[i] ^ XOR;
  return cobsDecode(x);
}

/** 바이트가 조각조각 와도 메시지를 하나씩 꺼냄 (0x01 = 급한 메시지 시작, 0x02 = 끝) */
export class FrameReader {
  private low: number[] = [];
  private high: number[] | null = null;
  constructor(private onMessage: (m: Uint8Array) => void) {}
  /** 반쯤 받은 것을 버림 (USB 처음에 나오는 REPL 글자 등) */
  reset(): void {
    this.low = [];
    this.high = null;
  }
  push(chunk: Uint8Array): void {
    for (const b of chunk) {
      if (b === 0x01) {
        if (this.high) {
          // 문서: 급한 메시지 중 또 0x01 = 틀린 상태 → 비우고 다시 맞춤
          this.high = null;
          this.low = [];
        }
        this.high = [];
      } else if (b === DELIM) {
        const buf = this.high ?? this.low;
        if (this.high) this.high = null;
        else this.low = [];
        if (buf.length) {
          try {
            this.onMessage(unpack(Uint8Array.from(buf)));
          } catch {
            // 깨진 틀은 버림
          }
        }
      } else {
        (this.high ?? this.low).push(b);
      }
    }
  }
}

// ---- CRC-32 (zlib 과 같음) — 스파이크는 4바이트 배수로 0 을 채워 계산 ----
const TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(data: Uint8Array, prev = 0): number {
  let c = (prev ^ 0xffffffff) >>> 0;
  for (const b of data) c = TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** 4바이트 배수가 되게 0 을 붙여 CRC */
export function crcPadded(data: Uint8Array, prev = 0): number {
  const pad = (4 - (data.length % 4)) % 4;
  if (!pad) return crc32(data, prev);
  const x = new Uint8Array(data.length + pad);
  x.set(data);
  return crc32(x, prev);
}

// ---- 메시지 ----
export const MSG = {
  InfoRequest: 0x00,
  InfoResponse: 0x01,
  StartFileUploadRequest: 0x0c,
  StartFileUploadResponse: 0x0d,
  TransferChunkRequest: 0x10,
  TransferChunkResponse: 0x11,
  GetHubNameRequest: 0x18,
  GetHubNameResponse: 0x19,
  DeviceUuidRequest: 0x1a,
  DeviceUuidResponse: 0x1b,
  ProgramFlowRequest: 0x1e,
  ProgramFlowResponse: 0x1f,
  ProgramFlowNotification: 0x20,
  ConsoleNotification: 0x21,
  DeviceNotificationRequest: 0x28,
  DeviceNotificationResponse: 0x29,
  TunnelMessage: 0x32,
  DeviceNotification: 0x3c,
  ClearSlotRequest: 0x46,
  ClearSlotResponse: 0x47,
} as const;

const enc = new TextEncoder();
const dec = new TextDecoder();

class W {
  private a: number[] = [];
  u8(v: number) { this.a.push(v & 0xff); return this; }
  u16(v: number) { this.a.push(v & 0xff, (v >> 8) & 0xff); return this; }
  u32(v: number) { this.a.push(v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff); return this; }
  bytes(b: Uint8Array) { for (const x of b) this.a.push(x); return this; }
  /** 이름 + NUL 하나 (32바이트로 채우면 허브가 거절했음 — 실제 허브 시험) */
  cstr(s: string, max: number) {
    const b = enc.encode(s).slice(0, max - 1);
    return this.bytes(b).u8(0);
  }
  done() { return Uint8Array.from(this.a); }
}

export const req = {
  info: () => new W().u8(MSG.InfoRequest).done(),
  hubName: () => new W().u8(MSG.GetHubNameRequest).done(),
  uuid: () => new W().u8(MSG.DeviceUuidRequest).done(),
  clearSlot: (slot: number) => new W().u8(MSG.ClearSlotRequest).u8(slot).done(),
  startUpload: (name: string, slot: number, crc: number) => new W().u8(MSG.StartFileUploadRequest).cstr(name, 32).u8(slot).u32(crc).done(),
  chunk: (runningCrc: number, data: Uint8Array) => new W().u8(MSG.TransferChunkRequest).u32(runningCrc).u16(data.length).bytes(data).done(),
  program: (stop: boolean, slot: number) => new W().u8(MSG.ProgramFlowRequest).u8(stop ? 1 : 0).u8(slot).done(),
  deviceNotify: (ms: number) => new W().u8(MSG.DeviceNotificationRequest).u16(ms).done(),
  tunnel: (data: Uint8Array) => new W().u8(MSG.TunnelMessage).u16(data.length).bytes(data).done(),
};

export interface HubInfo {
  rpc: string;
  firmware: string;
  maxPacket: number;
  maxMessage: number;
  maxChunk: number;
  product: number;
}

const dv = (m: Uint8Array) => new DataView(m.buffer, m.byteOffset, m.byteLength);

export function parseInfo(m: Uint8Array): HubInfo {
  const d = dv(m);
  return {
    rpc: `${d.getUint8(1)}.${d.getUint8(2)}.${d.getUint16(3, true)}`,
    firmware: `${d.getUint8(5)}.${d.getUint8(6)}.${d.getUint16(7, true)}`,
    maxPacket: d.getUint16(9, true),
    maxMessage: d.getUint16(11, true),
    maxChunk: d.getUint16(13, true),
    product: d.getUint16(15, true),
  };
}

/** NUL 앞까지 글자 */
export function cstrAt(m: Uint8Array, at: number): string {
  let e = at;
  while (e < m.length && m[e] !== 0) e++;
  return dec.decode(m.subarray(at, e));
}

// ---- 기기 알림 (포트 · 자이로 · 화면 · 배터리) ----
export interface DeviceState {
  battery?: number;
  imu?: { up: number; yawFace: number; yaw: number; pitch: number; roll: number; acc: [number, number, number]; gyro: [number, number, number] };
  display?: number[];
  /** 포트 0~5 (A~F) */
  ports: Record<number, PortState>;
}
export type PortState =
  | { kind: 'motor'; type: number; abs: number; power: number; speed: number; pos: number }
  | { kind: 'force'; value: number; pressed: boolean }
  | { kind: 'color'; color: number; r: number; g: number; b: number }
  | { kind: 'distance'; mm: number }
  | { kind: 'matrix'; px: number[] };

const SIZES: Record<number, number> = { 0x00: 2, 0x01: 21, 0x02: 26, 0x0a: 12, 0x0b: 4, 0x0c: 10, 0x0d: 4, 0x0e: 11 };

/** DeviceNotification(0x3C) → 상태. 이번 알림에 없는 포트는 빈 것으로 봄 */
export function parseDevices(m: Uint8Array): DeviceState {
  const d = dv(m);
  const size = d.getUint16(1, true);
  const st: DeviceState = { ports: {} };
  let i = 3;
  const end = Math.min(m.length, 3 + size);
  while (i < end) {
    const t = m[i];
    const n = SIZES[t];
    if (!n || i + n > end) break;
    switch (t) {
      case 0x00: st.battery = m[i + 1]; break;
      case 0x01:
        st.imu = {
          up: m[i + 1], yawFace: m[i + 2],
          yaw: d.getInt16(i + 3, true), pitch: d.getInt16(i + 5, true), roll: d.getInt16(i + 7, true),
          acc: [d.getInt16(i + 9, true), d.getInt16(i + 11, true), d.getInt16(i + 13, true)],
          gyro: [d.getInt16(i + 15, true), d.getInt16(i + 17, true), d.getInt16(i + 19, true)],
        };
        break;
      case 0x02: st.display = Array.from(m.subarray(i + 1, i + 26)); break;
      case 0x0a: st.ports[m[i + 1]] = { kind: 'motor', type: m[i + 2], abs: d.getInt16(i + 3, true), power: d.getInt16(i + 5, true), speed: d.getInt8(i + 7), pos: d.getInt32(i + 8, true) }; break;
      case 0x0b: st.ports[m[i + 1]] = { kind: 'force', value: m[i + 2], pressed: m[i + 3] === 1 }; break;
      case 0x0c: st.ports[m[i + 1]] = { kind: 'color', color: d.getInt8(i + 2), r: d.getUint16(i + 3, true), g: d.getUint16(i + 5, true), b: d.getUint16(i + 7, true) }; break;
      case 0x0d: st.ports[m[i + 1]] = { kind: 'distance', mm: d.getInt16(i + 2, true) }; break;
      case 0x0e: st.ports[m[i + 1]] = { kind: 'matrix', px: Array.from(m.subarray(i + 2, i + 11)) }; break;
    }
    i += n;
  }
  return st;
}
