import { afterEach, describe, expect, it, vi } from 'vitest';
import { connectHelper, HelperMissing, isMac, resumeHelper, type HelperDevice } from './helper';
import { counterOf } from './types';

/** 가짜 연결 도우미 — 실제 도우미의 글 메시지 약속 그대로, 브릭은 받은 메시지마다 '잘 받음'(02) 대답 */
type Opts = { devices?: HelperDevice[]; openOk?: boolean; refuse?: boolean; hello?: Record<string, unknown> };
let opts: Opts = {};
const sent: (string | Uint8Array)[] = [];
let last: FakeWS | null = null;

class FakeWS extends EventTarget {
  static OPEN = 1;
  readyState = 0;
  binaryType = 'blob';
  onopen: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onclose: (() => void) | null = null;
  onmessage: ((e: MessageEvent) => void) | null = null;
  constructor(public url: string) {
    super();
    last = this;
    setTimeout(() => {
      if (opts.refuse) return this.onerror?.();
      this.readyState = 1;
      this.onopen?.();
      this.emit(JSON.stringify({ op: 'hello', version: '1.0.1', brick: null, busy: false, ...opts.hello }));
    }, 0);
  }
  emit(data: string | ArrayBuffer) {
    const e = new MessageEvent('message', { data });
    this.dispatchEvent(e);
    this.onmessage?.(e);
  }
  send(d: string | Uint8Array) {
    sent.push(d);
    if (typeof d === 'string') {
      const o = JSON.parse(d) as { op: string };
      setTimeout(() => {
        if (o.op === 'adopt') this.emit(JSON.stringify({ op: 'adopt', ok: !!opts.hello?.brick, name: 'POP' }));
        if (o.op === 'list') this.emit(JSON.stringify({ op: 'list', devices: opts.devices ?? [] }));
        if (o.op === 'open') this.emit(JSON.stringify(opts.openOk === false ? { op: 'open', ok: false, error: '브릭과 연결하지 못했어요 (-536870195)' } : { op: 'open', ok: true, name: 'POP' }));
      }, 0);
      return;
    }
    const c = counterOf(d);
    setTimeout(() => this.emit(Uint8Array.from([0x03, 0x00, c & 0xff, c >> 8, 0x02]).buffer), 0);
  }
  close() {
    this.readyState = 3;
    setTimeout(() => this.onclose?.(), 0);
  }
}

const POP: HelperDevice = { name: 'POP', address: '00-16-53-82-75-c0', ev3: true, connected: false };
const MOUSE: HelperDevice = { name: 'Magic Mouse', address: 'aa', ev3: false, connected: true };

afterEach(() => {
  vi.unstubAllGlobals();
  opts = {};
  sent.length = 0;
  localStorage.clear();
});

describe('맥 연결 도우미', () => {
  it('맥만 도우미로', () => {
    expect(isMac('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/158.0.0.0')).toBe(true);
    expect(isMac('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/158.0.0.0')).toBe(false);
    expect(isMac('Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)')).toBe(false);
  });

  it('EV3 가 하나면 바로 연결하고 메시지를 주고받음', async () => {
    vi.stubGlobal('WebSocket', FakeWS);
    opts = { devices: [MOUSE, POP] };
    const choose = vi.fn();
    const t = await connectHelper(choose);
    expect(choose).not.toHaveBeenCalled();
    expect(sent.find((s) => typeof s === 'string' && s.includes('"open"'))).toContain(POP.address);
    const r = await t.send(Uint8Array.from([0x06, 0x00, 0x2a, 0x00, 0x00, 0x00, 0x00, 0x01]), 1000);
    expect(Array.from(r)).toEqual([0x03, 0x00, 0x2a, 0x00, 0x02]);
    expect(t.kind).toBe('bt');
    await t.close();
    expect(sent.at(-1)).toBe(JSON.stringify({ op: 'close' }));
  });

  it('EV3 가 여럿이면 고르게 하고, 고른 브릭을 기억', async () => {
    vi.stubGlobal('WebSocket', FakeWS);
    const B: HelperDevice = { ...POP, name: 'EV3', address: 'bb' };
    opts = { devices: [POP, B] };
    const choose = vi.fn(async (devs: HelperDevice[]) => devs[1]);
    const t = await connectHelper(choose);
    expect(choose).toHaveBeenCalledWith([POP, B], null);
    expect(localStorage.getItem('ev3.helper.last')).toBe('bb');
    await t.close();
  });

  it('브릭이 끊기면(도우미의 closed) onclose', async () => {
    vi.stubGlobal('WebSocket', FakeWS);
    opts = { devices: [POP] };
    const t = await connectHelper(vi.fn());
    const gone = new Promise<void>((ok) => (t.onclose = ok));
    last!.emit(JSON.stringify({ op: 'closed', why: '브릭과의 블루투스 연결이 끊겼어요' }));
    await gone;
    await expect(t.send(Uint8Array.from([0x06, 0x00, 0x01, 0x00, 0x00, 0x00, 0x00, 0x01]))).rejects.toThrow(/끊겼/);
  });

  it('페어링된 EV3 가 없으면 안내', async () => {
    vi.stubGlobal('WebSocket', FakeWS);
    opts = { devices: [MOUSE] };
    await expect(connectHelper(vi.fn())).rejects.toThrow(/페어링된 EV3 가 없어요/);
  });

  it('도우미가 브릭을 못 열면 그 이유', async () => {
    vi.stubGlobal('WebSocket', FakeWS);
    opts = { devices: [POP], openOk: false };
    await expect(connectHelper(vi.fn())).rejects.toThrow(/브릭과 연결하지 못했어요/);
  });

  it('도우미가 꺼져 있으면 한 번 켜 보고, 그래도 없으면 HelperMissing', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('WebSocket', FakeWS);
    opts = { refuse: true };
    const p = connectHelper(vi.fn());
    const r = expect(p).rejects.toBeInstanceOf(HelperMissing);
    await vi.advanceTimersByTimeAsync(15000);
    await r;
    vi.useRealTimers();
  });

  it('도우미가 브릭 연결을 붙잡고 있으면 고르지 않고 이어받음', async () => {
    vi.stubGlobal('WebSocket', FakeWS);
    opts = { devices: [POP], hello: { brick: { name: 'POP', address: POP.address } } };
    const t = await connectHelper(vi.fn());
    const ops = sent.filter((x): x is string => typeof x === 'string').map((x) => JSON.parse(x).op);
    expect(ops).toEqual(['adopt']);
    const r = await t.send(Uint8Array.from([0x06, 0x00, 0x07, 0x00, 0x00, 0x00, 0x00, 0x01]), 1000);
    expect(r[2]).toBe(7);
    await t.close();
  });

  it('페이지를 열 때: 붙잡은 연결이 있고 다른 탭이 안 쓰면 저절로 이어받음', async () => {
    vi.stubGlobal('WebSocket', FakeWS);
    vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/158' });
    opts = { hello: { brick: { name: 'POP', address: 'x' } } };
    const t = await resumeHelper();
    expect(t).not.toBeNull();
    await t!.close();
    sent.length = 0;
    opts = { hello: { brick: { name: 'POP', address: 'x' }, busy: true } };
    expect(await resumeHelper()).toBeNull();
    expect(sent).toEqual([]); // 다른 탭이 쓰는 중이면 아무 말도 안 함(빼앗지 않음)
    opts = { hello: { brick: null } };
    expect(await resumeHelper()).toBeNull();
  });
});
