// 전송 계층 — USB(WebHID) · 블루투스(Web Serial) · 가상 브릭이 같은 모양
// 지시서 4장: send(bytes): Promise<reply> 하나로 통일, 그 위에 프로토콜 계층.

export type TransportKind = 'usb' | 'bt' | 'sim';

export interface Transport {
  readonly kind: TransportKind;
  /** 메시지 하나(앞 2바이트 크기 포함)를 보내고, 같은 카운터의 응답 메시지를 받음 */
  send(msg: Uint8Array, timeoutMs?: number): Promise<Uint8Array>;
  /** 응답이 필요 없는 메시지(타입 0x80 · 0x81) */
  post(msg: Uint8Array): Promise<void>;
  close(): Promise<void>;
  /** 케이블을 뽑거나 블루투스가 끊기면 */
  onclose?: () => void;
}

export class TransportError extends Error {}

/** 메시지 카운터(2 · 3번째 바이트) */
export function counterOf(msg: Uint8Array): number {
  return msg[2] | (msg[3] << 8);
}
