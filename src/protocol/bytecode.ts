// VM 바이트코드 인자 만들기 — 펌웨어 bytecodes.h 의 LC0 · LC1 · LC2 · LC4 · LCS · GV0 … 와 같음
export const op = {
  PROGRAM_STOP: 0x02,
  PROGRAM_START: 0x03,
  PROGRAM_INFO: 0x0c,
  UI_READ: 0x81,
  SOUND: 0x94,
  INPUT_DEVICE_LIST: 0x98,
  INPUT_DEVICE: 0x99,
  INPUT_READ: 0x9a,
  INPUT_READSI: 0x9d,
  OUTPUT_STOP: 0xa3,
  OUTPUT_POWER: 0xa4,
  OUTPUT_SPEED: 0xa5,
  OUTPUT_START: 0xa6,
  OUTPUT_CLR_COUNT: 0xb2,
  OUTPUT_GET_COUNT: 0xb3,
  FILE: 0xc0,
  COM_GET: 0xd3,
} as const;

export const sub = {
  // UI_READ
  GET_VBATT: 1,
  GET_FW_VERS: 10,
  GET_LBATT: 18,
  // COM_GET
  GET_BRICKNAME: 13,
  // INPUT_DEVICE
  GET_TYPEMODE: 5,
  CLR_ALL: 10,
  GET_NAME: 21,
  GET_MODENAME: 22,
  READY_SI: 29,
  // FILE
  LOAD_IMAGE: 8,
  // PROGRAM_INFO
  GET_STATUS: 22,
} as const;

/** 프로그램 슬롯 — 사용자 프로그램은 1 */
export const USER_SLOT = 1;

/** 상수 — 크기에 맞춰 가장 짧게 */
export function lc(v: number): number[] {
  v = Math.trunc(v);
  if (v >= -31 && v <= 31) return [v & 0x3f];
  if (v >= -127 && v <= 127) return [0x81, v & 0xff];
  if (v >= -32767 && v <= 32767) return [0x82, v & 0xff, (v >> 8) & 0xff];
  return [0x83, v & 0xff, (v >> 8) & 0xff, (v >> 16) & 0xff, (v >>> 24) & 0xff];
}
export const lc0 = (v: number) => [v & 0x3f];
export const lc1 = (v: number) => [0x81, v & 0xff];
export const lc2 = (v: number) => [0x82, v & 0xff, (v >> 8) & 0xff];
export const lc4 = (v: number) => [0x83, v & 0xff, (v >> 8) & 0xff, (v >> 16) & 0xff, (v >>> 24) & 0xff];

/** 글자 상수 — 0x84 + 글자 + 0 */
export function lcs(s: string): number[] {
  return [0x84, ...new TextEncoder().encode(s), 0];
}

/** 전역 변수(응답 버퍼) 자리 */
export function gv(i: number): number[] {
  if (i < 32) return [0x60 | i];
  if (i < 256) return [0xe1, i];
  return [0xe2, i & 0xff, (i >> 8) & 0xff];
}

/** 지역 변수 자리 */
export function lv(i: number): number[] {
  if (i < 32) return [0x40 | i];
  if (i < 256) return [0xc1, i];
  return [0xc2, i & 0xff, (i >> 8) & 0xff];
}

/** 모터 포트 글자 → 비트(A=1, B=2, C=4, D=8) */
export function portBits(ports: string): number {
  let n = 0;
  for (const c of ports.toUpperCase()) {
    const i = 'ABCD'.indexOf(c);
    if (i >= 0) n |= 1 << i;
  }
  return n;
}
