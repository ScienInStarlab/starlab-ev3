// 바이트 흐름에서 메시지 자르기 — [크기 2바이트 LE][크기만큼]
export class Framer {
  private buf = new Uint8Array(0);

  push(chunk: Uint8Array): Uint8Array[] {
    const next = new Uint8Array(this.buf.length + chunk.length);
    next.set(this.buf);
    next.set(chunk, this.buf.length);
    this.buf = next;
    const out: Uint8Array[] = [];
    while (this.buf.length >= 2) {
      const len = this.buf[0] | (this.buf[1] << 8);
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
