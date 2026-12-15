// 브릭 하나 — 명령을 줄 세워 하나씩(응답을 받은 뒤 다음, 지시서 4장) 보내고 결과를 읽음
import type { Transport } from '../transport/types';
import { log } from '../transport/log';
import { L } from '../i18n';
import { gv, lc, lc0, op, portBits, sub, USER_SLOT } from './bytecode';
import { Code, type Var } from '../compiler/asm';
import { cstr, direct, le16, le32, readDirect, readSystem, STATUS, SYS, system, type SystemReply } from './packet';

export const TYPE = {
  NXT_TOUCH: 1,
  NXT_LIGHT: 2,
  NXT_SOUND: 3,
  NXT_COLOR: 4,
  NXT_ULTRASONIC: 5,
  NXT_TEMP: 6,
  LARGE_MOTOR: 7,
  MEDIUM_MOTOR: 8,
  TOUCH: 16,
  COLOR: 29,
  ULTRASONIC: 30,
  GYRO: 32,
  IR: 33,
  ENERGY: 99,
  UNKNOWN: 125,
  NONE: 126,
  ERROR: 127,
} as const;

export interface PortState {
  /** 0~3 = 센서 1~4, 4~7 = 모터 A~D */
  index: number;
  type: number;
  mode: number;
  value: number | null;
}

export interface BrickInfo {
  name: string;
  firmware: string;
  /** 배터리 % (0~100) */
  battery: number;
  /** 배터리 전압 V */
  volts: number;
}

export interface BrickFile {
  name: string;
  dir: boolean;
  size?: number;
}

export class BrickError extends Error {}

/** 모터 포트는 입력 장치 번호 16~19 로 읽음 (펌웨어 cInputGetDevice: No + Layer × 4 포트 × 4 브릭) */
export const MOTOR_DEVICE = 16;

const PORTS = 8;

/** 파일 보내기 조각 크기 — 메시지 하나가 1024바이트를 넘지 않게 */
export const DL_CHUNK = 960;

export class Brick {
  private counter = 0;
  private chain: Promise<unknown> = Promise.resolve();

  constructor(readonly t: Transport) {}

  private next(): number {
    this.counter = (this.counter + 1) & 0xffff;
    return this.counter;
  }

  /** 줄 세우기 — 앞 명령의 응답이 와야 다음 명령 */
  private queue<R>(job: () => Promise<R>): Promise<R> {
    const p = this.chain.then(job, job);
    this.chain = p.catch(() => undefined);
    return p;
  }

  /** 다이렉트 명령(응답 받음) → 전역 변수 값 */
  run(code: number[], globals = 0, timeoutMs?: number): Promise<Uint8Array> {
    return this.queue(async () => {
      const r = readDirect(await this.t.send(direct(this.next(), code, globals), timeoutMs));
      if (!r.ok) throw new BrickError(L('브릭이 명령을 실행하지 못했어요.', 'The brick could not run the command.'));
      return r.data;
    });
  }

  /** 짧은 삐 소리 — 응답을 받지 않는 명령(연결 점검: 브릭까지 말이 가는지 귀로 확인) */
  beep(freq = 880, ms = 150): Promise<void> {
    return this.t.post(direct(this.next(), [op.SOUND, ...lc0(1), ...lc(30), ...lc(freq), ...lc(ms)], 0, 0, false));
  }

  /** 다이렉트 명령 + 지역 변수(locals 바이트) */
  private runLocal(code: number[], locals: number): Promise<Uint8Array> {
    return this.queue(async () => {
      const r = readDirect(await this.t.send(direct(this.next(), code, 0, locals)));
      if (!r.ok) throw new BrickError(L('브릭이 명령을 실행하지 못했어요.', 'The brick could not run the command.'));
      return r.data;
    });
  }

  /** 시스템 명령 */
  sys(cmd: number, payload: number[], timeoutMs?: number): Promise<SystemReply> {
    return this.queue(async () => readSystem(await this.t.send(system(this.next(), cmd, payload), timeoutMs)));
  }

  async info(timeoutMs?: number): Promise<BrickInfo> {
    // 이름은 꼭(블루투스로 확인한 명령), 나머지는 하나씩 — 하나가 안 돼도 연결은 됨.
    // 전압(float)은 4의 배수 자리(0)에: 어긋난 자리에 쓰면 브릭이 '실행 못 함'으로 거절하기도 함
    const name = cText(await this.run([op.COM_GET, ...lc0(sub.GET_BRICKNAME), ...lc(32), ...gv(0)], 32, timeoutMs));
    const part = async (code: number[], size: number) => {
      try {
        return await this.run(code, size, timeoutMs);
      } catch (e) {
        if (!(e instanceof BrickError)) throw e;
        log(L(`브릭 정보 일부를 읽지 못함 (${code[0].toString(16)} ${code[1]})`, `Could not read part of the brick info (${code[0].toString(16)} ${code[1]})`), true);
        return null;
      }
    };
    const fw = await part([op.UI_READ, ...lc0(sub.GET_FW_VERS), ...lc(16), ...gv(0)], 16);
    const lb = await part([op.UI_READ, ...lc0(sub.GET_LBATT), ...gv(0)], 4);
    const vb = await part([op.UI_READ, ...lc0(sub.GET_VBATT), ...gv(0)], 4);
    return {
      name,
      firmware: fw ? cText(fw) : '?',
      battery: lb ? lb[0] : 0,
      volts: vb ? f32(vb, 0) ?? 0 : 0,
    };
  }

  /** 포트 8개(센서 1~4, 모터 A~D)의 종류 · 모드 · 값 — 한 번에. layer 0 = 연결한 브릭, 1~3 = 데이지체인 브릭 2~4 */
  async ports(modes?: (number | undefined)[], layer = 0): Promise<PortState[]> {
    const code: number[] = [];
    for (let i = 0; i < PORTS; i++) {
      const dev = i < 4 ? i : MOTOR_DEVICE + (i - 4);
      const g = i * 6;
      code.push(op.INPUT_DEVICE, ...lc0(sub.GET_TYPEMODE), ...lc0(layer), ...lc(dev), ...gv(g), ...gv(g + 1));
      // 종류 0 = 그대로, 모드 -1 = 그대로 (TYPE_KEEP · MODE_KEEP)
      const m = modes?.[i];
      code.push(op.INPUT_DEVICE, ...lc0(sub.READY_SI), ...lc0(layer), ...lc(dev), ...lc0(0), ...lc(m ?? -1), ...lc0(1), ...gv(g + 2));
    }
    const d = await this.run(code, PORTS * 6);
    const out: PortState[] = [];
    for (let i = 0; i < PORTS; i++) {
      const g = i * 6;
      const type = d[g];
      out.push({ index: i, type, mode: (d[g + 1] << 24) >> 24, value: isConnected(type) ? f32(d, g + 2) : null });
    }
    return out;
  }

  /** 모터 돌리기 — 속도 −100 ~ 100 (멈출 때까지) */
  motorRun(ports: string, speed: number, layer = 0): Promise<Uint8Array> {
    const b = portBits(ports);
    return this.run([op.OUTPUT_SPEED, ...lc0(layer), ...lc0(b), ...lc(clamp(speed)), op.OUTPUT_START, ...lc0(layer), ...lc0(b)]);
  }

  /** 모터 멈추기 — brake 참 = 브레이크, 거짓 = 풀기 */
  motorStop(ports: string, brake = true, layer = 0): Promise<Uint8Array> {
    return this.run([op.OUTPUT_STOP, ...lc0(layer), ...lc0(portBits(ports)), ...lc0(brake ? 1 : 0)]);
  }

  /** 모터 회전 수 0 으로 */
  motorReset(ports: string, layer = 0): Promise<Uint8Array> {
    return this.run([op.OUTPUT_CLR_COUNT, ...lc0(layer), ...lc0(portBits(ports))]);
  }

  /** 센서 값 초기화(자이로 0 등) */
  sensorsClear(): Promise<Uint8Array> {
    return this.run([op.INPUT_DEVICE, ...lc0(sub.CLR_ALL), ...lc0(-1)]);
  }

  /** 실행 중인 프로그램 멈추기 + 모든 모터 멈춤 */
  async stopProgram(): Promise<Uint8Array> {
    const r = await this.run([op.PROGRAM_STOP, ...lc0(USER_SLOT), op.OUTPUT_STOP, ...lc0(0), ...lc0(15), ...lc0(0)]);
    // 데이지체인 브릭 2~4 모터도 — 이어진 브릭이 없으면 거절될 수 있어 따로 · 실패는 무시
    for (const l of [1, 2, 3]) await this.run([op.OUTPUT_STOP, ...lc0(l), ...lc0(15), ...lc0(0)], 0, 1500).catch(() => undefined);
    return r;
  }

  /**
   * 파일 보내기 — 경로는 lms2012/sys 기준(예: '../prjs/이름/이름.rbf'). 폴더가 없으면 브릭이 만듦.
   * onProgress(보낸 바이트, 전체)
   */
  async download(path: string, bytes: Uint8Array, onProgress?: (sent: number, total: number) => void): Promise<void> {
    const b = await this.sys(SYS.BEGIN_DOWNLOAD, [...le32(bytes.length), ...cstr(path)]);
    if (b.status !== 0) throw new BrickError(L(`파일을 보내지 못했어요 (${path}): ${STATUS[b.status] ?? b.status}`, `Could not send the file (${path}): ${STATUS[b.status] ?? b.status}`));
    const handle = b.data[0];
    let sent = 0;
    onProgress?.(0, bytes.length);
    while (sent < bytes.length) {
      const part = bytes.subarray(sent, sent + DL_CHUNK);
      const c = await this.sys(SYS.CONTINUE_DOWNLOAD, [handle, ...part]);
      sent += part.length;
      const last = sent >= bytes.length;
      // 마지막 조각은 '파일 끝'(8) 이 정상
      if (!(c.status === 0 || (last && c.status === 8))) throw new BrickError(L(`파일을 보내다 멈췄어요 (${path}): ${STATUS[c.status] ?? c.status}`, `File transfer stopped (${path}): ${STATUS[c.status] ?? c.status}`));
      onProgress?.(sent, bytes.length);
    }
  }

  /** 브릭에 있는 .rbf 실행 — 사용자 슬롯에 올리고 시작(지역 변수 8바이트: 크기 · 시작 위치) */
  async startProgram(path: string): Promise<void> {
    const size: Var = { g: false, off: 0, ty: 'w', size: 4 };
    const ip: Var = { g: false, off: 4, ty: 'w', size: 4 };
    const c = new Code();
    c.op('FILE.LOAD_IMAGE', USER_SLOT, { str: path }, size, ip);
    c.op('PROGRAM_START', USER_SLOT, size, ip, 0);
    await this.runLocal(c.finish(), 8);
  }

  /** 사용자 슬롯 프로그램 상태 — 실행 중이면 true */
  async programRunning(): Promise<boolean> {
    const c = new Code();
    c.op('PROGRAM_INFO.GET_STATUS', USER_SLOT, { g: true, off: 0, ty: 'b', size: 1 });
    const d = await this.run(c.finish(), 1);
    // OBJSTAT: RUNNING 0x10 · WAITING 0x20 · STOPPED 0x40 · HALTED 0x80
    const st = d[0];
    return st === 0x10 || st === 0x20 || st === 0x80;
  }

  /** 폴더 안 목록 — 경로는 lms2012/sys 기준(예: '../prjs/') */
  async listFiles(path: string): Promise<BrickFile[]> {
    const MAX = 1000;
    const r = await this.sys(SYS.LIST_FILES, [...le16(MAX), ...cstr(path)]);
    if (r.status !== 0 && r.status !== 8) throw new BrickError(L(`목록을 읽지 못했어요: ${STATUS[r.status] ?? r.status}`, `Could not read the file list: ${STATUS[r.status] ?? r.status}`));
    const total = r.data[0] | (r.data[1] << 8) | (r.data[2] << 16) | (r.data[3] << 24);
    const handle = r.data[4];
    let bytes = r.data.slice(5);
    // 1000바이트가 넘으면 이어 읽기
    while (bytes.length < total && r.status === 0) {
      const c = await this.sys(SYS.CONTINUE_LIST_FILES, [handle, ...le16(MAX)]);
      if (c.status !== 0 && c.status !== 8) break;
      const more = c.data.slice(1);
      if (!more.length) break;
      const n = new Uint8Array(bytes.length + more.length);
      n.set(bytes);
      n.set(more, bytes.length);
      bytes = n;
      if (c.status === 8) break;
    }
    return parseList(new TextDecoder().decode(bytes));
  }

  /** 파일(또는 빈 폴더) 지우기 — 경로는 lms2012/sys 기준 */
  async deleteFile(path: string): Promise<void> {
    const r = await this.sys(SYS.DELETE_FILE, cstr(path));
    if (r.status !== 0) throw new BrickError(L(`지우지 못했어요: ${STATUS[r.status] ?? r.status}`, `Could not delete: ${STATUS[r.status] ?? r.status}`));
  }

  close(): Promise<void> {
    return this.t.close();
  }
}

/** LIST_FILES 결과 — 파일: 'MD5(32) 크기(8, 16진) 이름', 폴더: '이름/' */
export function parseList(text: string): BrickFile[] {
  const out: BrickFile[] = [];
  for (const line of text.split('\n')) {
    if (!line) continue;
    if (line.endsWith('/')) {
      const name = line.slice(0, -1);
      if (name !== '.' && name !== '..') out.push({ name, dir: true });
      continue;
    }
    const m = line.match(/^([0-9A-Fa-f]{32}) ([0-9A-Fa-f]{8}) (.+)$/);
    if (m) out.push({ name: m[3], dir: false, size: parseInt(m[2], 16) });
    else out.push({ name: line, dir: false });
  }
  return out.sort((a, b) => Number(b.dir) - Number(a.dir) || a.name.localeCompare(b.name));
}

export function isConnected(type: number): boolean {
  return type !== TYPE.NONE && type !== TYPE.ERROR && type !== TYPE.UNKNOWN && type !== 0;
}

function clamp(v: number): number {
  return Math.max(-100, Math.min(100, Math.round(v)));
}

function f32(d: Uint8Array, at: number): number | null {
  if (at + 4 > d.length) return null;
  const v = new DataView(d.buffer, d.byteOffset + at, 4).getFloat32(0, true);
  return Number.isFinite(v) ? v : null;
}

function cText(b: Uint8Array): string {
  const z = b.indexOf(0);
  return new TextDecoder().decode(z >= 0 ? b.subarray(0, z) : b).trim();
}
