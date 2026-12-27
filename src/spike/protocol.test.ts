import { describe, expect, it } from 'vitest';
import { FrameReader, cobsDecode, cobsEncode, crc32, crcPadded, pack, parseDevices, parseInfo, req, unpack } from './protocol';

describe('spike protocol', () => {
  it('matches the frame verified on a real hub (start slot 1)', () => {
    expect(Array.from(pack(req.program(false, 1)))).toEqual([0x07, 0x1d, 0x54, 0x00, 0x02]);
  });
  it('round-trips COBS for all byte values and long runs', () => {
    const cases = [new Uint8Array([0]), new Uint8Array([1, 2, 0]), Uint8Array.from({ length: 300 }, (_, i) => i & 0xff), new Uint8Array(200).fill(7)];
    for (const c of cases) {
      const e = cobsEncode(c);
      expect(e.every((b) => b > 2)).toBe(true);
      expect(Array.from(cobsDecode(e))).toEqual(Array.from(c));
      expect(Array.from(unpack(pack(c)))).toEqual(Array.from(c));
    }
  });
  it('splits a byte stream into messages', () => {
    const got: number[][] = [];
    const r = new FrameReader((m) => got.push(Array.from(m)));
    const a = pack(req.info()), b = pack(req.clearSlot(5));
    const all = new Uint8Array([...a, ...b]);
    r.push(all.subarray(0, 3)); r.push(all.subarray(3));
    expect(got).toEqual([[0x00], [0x46, 5]]);
  });
  it('crc32 = zlib, padded to 4', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
    expect(crcPadded(new Uint8Array([1, 2, 3]))).toBe(crc32(new Uint8Array([1, 2, 3, 0])));
  });
  it('upload request: name + NUL, slot, crc', () => {
    const m = req.startUpload('program.py', 3, 0x11223344);
    expect(m[0]).toBe(0x0c);
    expect(m.length).toBe(1 + 11 + 1 + 4);
    expect(Array.from(m.slice(12))).toEqual([3, 0x44, 0x33, 0x22, 0x11]);
  });
  it('parses info and device notifications', () => {
    const info = new Uint8Array([1, 1, 0, 0, 0, 1, 2, 3, 0, 0x14, 0, 0x00, 0x02, 0x00, 0x02, 0, 0]);
    expect(parseInfo(info)).toMatchObject({ firmware: '1.2.3', maxPacket: 20, maxChunk: 512 });
    const body = [0x00, 87, 0x0a, 0, 0x31, 10, 0, 0, 0, 50, 0x2c, 1, 0, 0, 0x0d, 1, 0x64, 0x00];
    const m = new Uint8Array([0x3c, body.length, 0, ...body]);
    const st = parseDevices(m);
    expect(st.battery).toBe(87);
    expect(st.ports[0]).toMatchObject({ kind: 'motor', type: 0x31, speed: 50, pos: 300 });
    expect(st.ports[1]).toMatchObject({ kind: 'distance', mm: 100 });
  });
});
