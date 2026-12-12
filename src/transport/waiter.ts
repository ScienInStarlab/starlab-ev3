// 응답 기다리기 — 카운터가 같은 응답이 오면 풀어 줌
import { counterOf, TransportError } from './types';

export class Waiter {
  private wait = new Map<number, { ok: (m: Uint8Array) => void; no: (e: Error) => void; t: ReturnType<typeof setTimeout> }>();

  expect(counter: number, timeoutMs: number): Promise<Uint8Array> {
    return new Promise((ok, no) => {
      const t = setTimeout(() => {
        this.wait.delete(counter);
        no(new TransportError('브릭이 대답하지 않아요 (시간 초과)'));
      }, timeoutMs);
      this.wait.set(counter, { ok, no, t });
    });
  }

  deliver(msg: Uint8Array): void {
    const w = this.wait.get(counterOf(msg));
    if (!w) return; // 기다리지 않던 응답(늦게 온 것)은 버림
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
