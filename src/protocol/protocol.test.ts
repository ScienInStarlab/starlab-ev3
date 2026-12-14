// 펌웨어 소스(c_com.h)의 예시 바이트와 맞대어 시험
import { describe, expect, it } from 'vitest';
import { gv, lc, lc0, lc1, lc2, lc4, lcs, op, portBits, sub } from './bytecode';
import { cstr, direct, hex, le32, readDirect, readSystem, SYS, system } from './packet';
import { Brick, DL_CHUNK, parseList } from './brick';
import { brickSafe, sendAndRun, type RunPlan } from './upload';
import { defaultSim, readPar, simTransport } from '../transport/sim';
import { Framer } from '../transport/framer';

const C = 0x1234; // 메시지 카운터 — 예시의 xxxx 자리
const X = (h: string) => h.replace('xxxx', '3412');

describe('다이렉트 명령 — 문서 예시', () => {
  it('opOUTPUT_POWER + START (A 포트 20)', () => {
    const m = direct(C, [op.OUTPUT_POWER, ...lc0(0), ...lc0(1), ...lc0(20), op.OUTPUT_START, ...lc0(0), ...lc0(1)], 0, 0, false);
    expect(hex(m)).toBe(X('0C00xxxx800000A4000114A60001'));
  });
  it('opOUTPUT_STOP (A, 풀기)', () => {
    expect(hex(direct(C, [op.OUTPUT_STOP, ...lc0(0), ...lc0(1), ...lc0(0)], 0, 0, false))).toBe(X('0900xxxx800000A3000100'));
  });
  it('opINPUT_READ (1번 포트, 전역 1바이트)', () => {
    expect(hex(direct(C, [op.INPUT_READ, ...lc0(0), ...lc0(0), ...lc0(0), ...lc0(0), ...gv(0)], 1))).toBe(X('0B00xxxx0001009A0000000060'));
  });
  it('opINPUT_DEVICE GET_NAME (16바이트)', () => {
    expect(hex(direct(C, [op.INPUT_DEVICE, ...lc0(0), ...lc0(0), ...lc0(sub.GET_NAME), ...lc0(16), ...gv(0)], 16))).toBe(X('0B00xxxx001000990000151060'));
  });
  it('opINPUT_DEVICE_LIST', () => {
    expect(hex(direct(C, [op.INPUT_DEVICE_LIST, ...lc0(4), ...gv(0), ...gv(4)], 5))).toBe(X('0900xxxx00050098046064'));
  });
  it('지역 변수 자리 (opMEMORY_WRITE 예시 머리 0x1400 = 지역 5)', () => {
    expect(hex(direct(C, [], 0, 5, false))).toBe(X('0500xxxx800014'));
  });
  it('응답 읽기 — GET_NAME "Open"', () => {
    const r = readDirect(Uint8Array.from(Buffer.from(X('1300xxxx024F70656E202020202020202020202000'), 'hex')));
    expect(r.ok).toBe(true);
    expect(new TextDecoder().decode(r.data).replace(/\0/g, '').trim()).toBe('Open');
  });
});

describe('시스템 명령', () => {
  it('BEGIN_DOWNLOAD 예시 모양', () => {
    const name = [...new TextEncoder().encode('../apps/tst/tst.rbf'), 0];
    const m = system(C, SYS.BEGIN_DOWNLOAD, [0x10, 0, 0, 0, ...name]);
    expect(hex(m).slice(0, 12)).toBe(X('1C00xxxx0192'));
    expect(hex(m).slice(20)).toBe('2E2E2F617070732F7473742F7473742E72626600');
  });
  it('응답 — 0600xxxx03920000', () => {
    const r = readSystem(Uint8Array.from(Buffer.from(X('0600xxxx03920000'), 'hex')));
    expect(r).toMatchObject({ ok: true, cmd: 0x92, status: 0 });
  });
  it('파일 목록 읽기', () => {
    const t = `./\n../\nBrkProg_SAVE/\n${'A'.repeat(32)} 00000200 Program.rbf\n`;
    expect(parseList(t)).toEqual([
      { name: 'BrkProg_SAVE', dir: true },
      { name: 'Program.rbf', dir: false, size: 512 },
    ]);
  });
});

describe('인자 꼴', () => {
  it('상수 크기 · 부호', () => {
    expect(lc(5)).toEqual(lc0(5));
    expect(lc(-1)).toEqual([0x3f]);
    expect(lc(100)).toEqual(lc1(100));
    expect(lc(-100)).toEqual(lc1(-100));
    expect(lc(1000)).toEqual(lc2(1000));
    expect(lc(100000)).toEqual(lc4(100000));
    expect(lcs('ab')).toEqual([0x84, 0x61, 0x62, 0]);
    expect(gv(40)).toEqual([0xe1, 40]);
  });
  it('되읽기(가상 브릭의 해석기)', () => {
    for (const v of [0, 31, -31, -1, 32, -100, 127, 1000, -1000, 70000]) {
      expect(readPar(Uint8Array.from(lc(v)), 0)[0], String(v)).toEqual({ k: 'c', v });
    }
    expect(readPar(Uint8Array.from(gv(300)), 0)[0]).toMatchObject({ k: 'g', i: 300 });
  });
  it('포트 비트', () => {
    expect(portBits('B+C')).toBe(6);
    expect(portBits('A')).toBe(1);
    expect(portBits('ABCD')).toBe(15);
  });
});

describe('메시지 자르기', () => {
  it('여러 조각 · 붙은 메시지', () => {
    const f = new Framer();
    expect(f.push(Uint8Array.from([0x03, 0x00, 0x01]))).toEqual([]);
    const out = f.push(Uint8Array.from([0x00, 0x02, 0x03, 0x00, 0x02, 0x00, 0x02]));
    expect(out.map((m) => hex(m))).toEqual(['0300010002', '0300020002']);
  });
});

describe('가상 브릭과 주고받기', () => {
  it('정보 · 포트 · 모터 · 파일', async () => {
    const b = new Brick(simTransport(undefined, 0));
    const info = await b.info();
    expect(info).toMatchObject({ name: 'EV3', firmware: 'V1.10E', battery: 78 });
    expect(info.volts).toBeCloseTo(7.62, 2);
    const ports = await b.ports();
    expect(ports.map((p) => p.type)).toEqual([16, 32, 29, 30, 8, 7, 7, 126]);
    expect(ports[7].value).toBeNull();
    await b.motorRun('B', 50);
    await new Promise((r) => setTimeout(r, 120));
    await b.motorStop('B');
    const after = await b.ports();
    expect(after[5].value!).toBeGreaterThan(0);
    await b.motorReset('B');
    expect((await b.ports())[5].value).toBe(0);
    // 센서 모드 바꾸기 — 같은 명령에서 종류 · 모드를 먼저 읽으므로 다음 읽기에 보임
    await b.ports([undefined, undefined, 2]);
    expect((await b.ports())[2].mode).toBe(2);
    const top = await b.listFiles('../prjs/');
    expect(top.filter((f) => f.dir).map((f) => f.name)).toEqual(['BrkProg_SAVE', 'charging', 'gyro']);
    await b.deleteFile('../prjs/gyro/m01.rbf');
    expect((await b.listFiles('../prjs/gyro/')).map((f) => f.name)).toEqual(['Program.rbf']);
  });

  it('명령을 겹쳐 불러도 하나씩 보냄', async () => {
    let inFlight = 0, max = 0;
    const sim = simTransport(undefined, 5);
    const send = sim.send.bind(sim);
    sim.send = async (m) => {
      inFlight++;
      max = Math.max(max, inFlight);
      try {
        return await send(m);
      } finally {
        inFlight--;
      }
    };
    const b = new Brick(sim);
    await Promise.all([b.info(), b.ports(), b.motorStop('A'), b.listFiles('../prjs/')]);
    expect(max).toBe(1);
  });
});

describe('실행하기 — 보내기 · 실행 · 멈춤', () => {
  it('BEGIN_DOWNLOAD 메시지: 크기 4바이트 LE + 경로', () => {
    const m = system(1, SYS.BEGIN_DOWNLOAD, [...le32(1500), ...cstr('../prjs/a/b.rbf')]);
    expect(Array.from(m.subarray(4, 10))).toEqual([0x01, 0x92, 0xdc, 0x05, 0, 0]);
  });

  it('LOAD_IMAGE + PROGRAM_START 바이트 (펌웨어 문서 예시와 같은 꼴)', async () => {
    const sent: Uint8Array[] = [];
    const sim = simTransport(undefined, 0);
    const send = sim.send.bind(sim);
    sim.send = (m, t) => (sent.push(m), send(m, t));
    const b = new Brick(sim);
    await b.download('../prjs/a/b.rbf', new Uint8Array(10));
    sent.length = 0;
    await b.startProgram('../prjs/a/b.rbf');
    // 00 [h: locals 8 << 10] C0 08 01 84 경로 00 40 44 03 01 40 44 00
    const m = sent[0];
    expect(Array.from(m.subarray(4, 7))).toEqual([0x00, 0x00, 0x20]);
    const path = cstr('../prjs/a/b.rbf');
    expect(Array.from(m.subarray(7))).toEqual([0xc0, 0x08, 0x01, 0x84, ...path, 0x40, 0x44, 0x03, 0x01, 0x40, 0x44, 0x00]);
  });

  it('큰 파일은 조각으로 보내고 브릭에 그대로 저장, 실행 · 상태 · 멈춤', async () => {
    const st = defaultSim();
    const b = new Brick(simTransport(st, 0));
    const data = new Uint8Array(DL_CHUNK * 2 + 77).map((_, i) => i * 7);
    const prog: number[] = [];
    await b.download('../prjs/t/t.rbf', data, (s) => prog.push(s));
    expect(prog[prog.length - 1]).toBe(data.length);
    expect(prog.length).toBe(4);
    expect(Array.from(st.blobs!.get('../prjs/t/t.rbf')!)).toEqual(Array.from(data));
    expect(await b.programRunning()).toBe(false);
    await b.startProgram('../prjs/t/t.rbf');
    expect(await b.programRunning()).toBe(true);
    await b.stopProgram();
    expect(await b.programRunning()).toBe(false);
  });

  it('없는 파일은 실행하지 못함', async () => {
    const b = new Brick(simTransport(undefined, 0));
    await expect(b.startProgram('../prjs/x/none.rbf')).rejects.toThrow();
  });

  it('브릭 파일 이름', () => {
    expect(brickSafe('Program')).toBe('Program');
    expect(brickSafe('rescue maze')).toBe('rescue maze');
    const k1 = brickSafe('라인트레이싱');
    const k2 = brickSafe('라인 따라가기');
    expect(k1).toMatch(/^program_[0-9a-f]{4}$/);
    expect(k1).not.toBe(k2);
    expect(brickSafe('Line따라')).toMatch(/^Line_[0-9a-f]{4}$/);
  });
});

describe('다운로드만 · 다운로드 후 실행', () => {
  const plan: RunPlan = { folder: '../prjs/p/', rbfPath: '../prjs/p/a.rbf', rbf: new Uint8Array([1, 2]), files: [{ path: '../prjs/p/s.rsf', bytes: new Uint8Array([3]) }], missing: [] };
  const fake = () => {
    const log: string[] = [];
    const b = {
      stopProgram: async () => void log.push('stop'),
      download: async (path: string) => void log.push('dl ' + path),
      startProgram: async (path: string) => void log.push('start ' + path),
    } as unknown as Brick;
    return { b, log };
  };
  it('다운로드만 — 보내기만 하고 실행하지 않음', async () => {
    const { b, log } = fake();
    await sendAndRun(b, plan, undefined, false);
    expect(log).toEqual(['stop', 'dl ../prjs/p/s.rsf', 'dl ../prjs/p/a.rbf']);
  });
  it('다운로드 후 실행 — 보낸 뒤 실행', async () => {
    const { b, log } = fake();
    await sendAndRun(b, plan);
    expect(log).toEqual(['stop', 'dl ../prjs/p/s.rsf', 'dl ../prjs/p/a.rbf', 'start ../prjs/p/a.rbf']);
  });
});
