// 응답 기다리기 — 카운터가 같은 응답이 오면 풀어 줌
import { log } from './log';
import { L } from '../i18n';
import { counterOf, TransportError } from './types';

/** 시간 초과 오류를 알아보는 글 — 두 말 모두 */
export const TIMEOUT_RE = /시간 초과|timed out/;

export class Waiter {
  /** 시간 초과 때 — 받던 조각을 버리게(어긋난 채로 멈추지 않게) */
  ontimeout?: () => void;

  private wait = new Map<number, { ok: (m: Uint8Array) => void; no: (e: Error) => void; t: ReturnType<typeof setTimeout> }>();

  expect(counter: number, timeoutMs: number): Promise<Uint8Array> {
    return new Promise((ok, no) => {
      const t = setTimeout(() => {
        this.wait.delete(counter);
        log(L(`응답 없음 (메시지 ${counter}, ${timeoutMs / 1000}초)`, `No reply (message ${counter}, ${timeoutMs / 1000}s)`), true);
        this.ontimeout?.();
        no(new TransportError(L('브릭이 대답하지 않아요 (시간 초과)', 'The brick is not responding (timed out)')));
      }, timeoutMs);
      this.wait.set(counter, { ok, no, t });
    });
  }

  deliver(msg: Uint8Array): void {
    const w = this.wait.get(counterOf(msg));
    if (!w) {
      log(L(`늦게 온 응답 버림 (메시지 ${counterOf(msg)})`, `Dropped a late reply (message ${counterOf(msg)})`));
      return;
    }
    clearTimeout(w.t);
    this.wait.delete(counterOf(msg));
    w.ok(msg);
  }

  failAll(e: Error): void {
    for (const w of this.wait.values()) {
      clearTimeout(w.t);
      w.no(e);
    }
    this.wait.clear();
  }
}
