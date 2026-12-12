// 바이트 흐름에서 메시지 자르기 — [크기 2바이트 LE][크기만큼]
/** 이보다 큰 크기는 어긋난 것으로 봄 (우리가 받는 응답은 1100바이트를 넘지 않음) */
export const MAX_MSG = 2048;

export class Framer {
  private buf = new Uint8Array(0);
  /** 다시 맞추느라 버린 바이트 수 */
  dropped = 0;

  push(chunk: Uint8Array): Uint8Array[] {
    const next = new Uint8Array(this.buf.length + chunk.length);
    next.set(this.buf);
    next.set(chunk, this.buf.length);
    this.buf = next;
    const out: Uint8Array[] = [];
    while (this.buf.length >= 2) {
      const len = this.buf[0] | (this.buf[1] << 8);
      // 크기가 말이 안 되면(0 · 너무 큼) 한 바이트씩 버리며 다시 맞춤
      // 응답 타입(5번째 바이트)은 0x02 ~ 0x05 뿐
      const badType = this.buf.length >= 5 && (this.buf[4] < 0x02 || this.buf[4] > 0x05);
      if (len < 3 || len > MAX_MSG || badType) {
        this.buf = this.buf.slice(1);
        this.dropped++;
        continue;
      }
      if (this.buf.length < len + 2) break;
      out.push(this.buf.slice(0, len + 2));
      this.buf = this.buf.slice(len + 2);
    }
    return out;
  }

  reset(): void {
    this.buf = new Uint8Array(0);
  }
}
