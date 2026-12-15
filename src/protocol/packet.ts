// 메시지 꼴 — [크기 2 LE][카운터 2 LE][타입][...]  (펌웨어 c_com.h)
import { L } from '../i18n';
export const T = {
  DIRECT_REPLY: 0x00,
  DIRECT_NO_REPLY: 0x80,
  SYSTEM_REPLY: 0x01,
  SYSTEM_NO_REPLY: 0x81,
  R_DIRECT: 0x02,
  R_DIRECT_ERROR: 0x04,
  R_SYSTEM: 0x03,
  R_SYSTEM_ERROR: 0x05,
} as const;

export const SYS = {
  BEGIN_DOWNLOAD: 0x92,
  CONTINUE_DOWNLOAD: 0x93,
  BEGIN_UPLOAD: 0x94,
  CONTINUE_UPLOAD: 0x95,
  CLOSE_FILEHANDLE: 0x98,
  LIST_FILES: 0x99,
  CONTINUE_LIST_FILES: 0x9a,
  CREATE_DIR: 0x9b,
  DELETE_FILE: 0x9c,
  WRITEMAILBOX: 0x9e,
} as const;

/** 시스템 응답 상태 0x00 ~ 0x0C */
const STATUS_TEXT: [string, string][] = [
  ['성공', 'Success'],
  ['알 수 없는 파일 번호', 'Unknown file handle'],
  ['파일이 준비되지 않음', 'File not ready'],
  ['파일이 깨짐', 'Corrupt file'],
  ['파일 번호가 모자람', 'No file handles left'],
  ['권한 없음', 'No permission'],
  ['잘못된 경로', 'Invalid path'],
  ['이미 있는 파일', 'File already exists'],
  ['파일 끝', 'End of file'],
  ['크기 오류', 'Size error'],
  ['알 수 없는 오류', 'Unknown error'],
  ['잘못된 파일 이름', 'Invalid file name'],
  ['잘못된 연결', 'Invalid connection'],
];
/** 0x00 ~ 0x0C — 읽을 때 지금 화면 말로 */
export const STATUS: Record<number, string> = {};
STATUS_TEXT.forEach(([ko, en], i) => Object.defineProperty(STATUS, i, { get: () => L(ko, en), enumerable: true }));

function frame(counter: number, body: number[]): Uint8Array {
  const len = body.length + 2;
  return new Uint8Array([len & 0xff, (len >> 8) & 0xff, counter & 0xff, (counter >> 8) & 0xff, ...body]);
}

/** 다이렉트 명령: 전역 변수 globals 바이트(≤1021) · 지역 locals 바이트(≤64) */
export function direct(counter: number, code: number[], globals = 0, locals = 0, reply = true): Uint8Array {
  if (globals > 1021 || locals > 63) throw new Error(L('변수 자리가 너무 커요', 'Too much variable space'));
  const h = globals | (locals << 10);
  return frame(counter, [reply ? T.DIRECT_REPLY : T.DIRECT_NO_REPLY, h & 0xff, (h >> 8) & 0xff, ...code]);
}

export function system(counter: number, cmd: number, payload: number[], reply = true): Uint8Array {
  return frame(counter, [reply ? T.SYSTEM_REPLY : T.SYSTEM_NO_REPLY, cmd, ...payload]);
}

export interface DirectReply {
  counter: number;
  ok: boolean;
  /** 전역 변수 값(응답 버퍼) */
  data: Uint8Array;
}
export interface SystemReply {
  counter: number;
  ok: boolean;
  cmd: number;
  status: number;
  data: Uint8Array;
}

export function readDirect(m: Uint8Array): DirectReply {
  const t = m[4];
  if (t !== T.R_DIRECT && t !== T.R_DIRECT_ERROR) throw new Error(L(`다이렉트 응답이 아니에요 (0x${t.toString(16)})`, `Not a direct-command reply (0x${t.toString(16)})`));
  return { counter: m[2] | (m[3] << 8), ok: t === T.R_DIRECT, data: m.slice(5) };
}

export function readSystem(m: Uint8Array): SystemReply {
  const t = m[4];
  if (t !== T.R_SYSTEM && t !== T.R_SYSTEM_ERROR) throw new Error(L(`시스템 응답이 아니에요 (0x${t.toString(16)})`, `Not a system-command reply (0x${t.toString(16)})`));
  return { counter: m[2] | (m[3] << 8), ok: t === T.R_SYSTEM, cmd: m[5], status: m[6], data: m.slice(7) };
}

export const le16 = (n: number) => [n & 0xff, (n >> 8) & 0xff];
export const le32 = (n: number) => [n & 0xff, (n >> 8) & 0xff, (n >> 16) & 0xff, (n >>> 24) & 0xff];
export const cstr = (s: string) => [...new TextEncoder().encode(s), 0];

export function hex(b: Uint8Array | number[]): string {
  return Array.from(b, (x) => x.toString(16).padStart(2, '0').toUpperCase()).join('');
}
