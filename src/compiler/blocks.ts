// 블록 → 바이트코드. 블록 동작의 근거는 펌웨어 명령 설명(bytecodes.h · c_*.c) — EV3 Lab 내부 코드는 보지 않는다.
// 펌웨어와 EV3 Lab 사이를 우리가 정한 부분(조향 → turn, LED 색 번호, 글자 칸 크기 …)은 docs/findings.md 에 적는다.
import type { BlockNode } from '../model/types';
import { type Arg, type Var, isVar } from './asm';
import { type Expr, ExprError, parseExpr } from './expr';
import { STR as STR_LEN, type Unit } from './compile';
import { L } from '../i18n';

export interface Emitter {
  /** 보통 실행(시퀀스 안 블록) */
  emit(u: Unit, n: BlockNode): void;
  /** 대기 블록으로 쓸 때 */
  wait?(u: Unit, n: BlockNode): void;
  /** 비교 결과(논리) — 스위치 · 루프 끝 조건 · 대기 */
  cond?(u: Unit, n: BlockNode): Arg;
  /** 측정 값(숫자) — 숫자 스위치 조건 */
  value?(u: Unit, n: BlockNode): Arg;
}

// ── 도우미 ─────────────────────────────

/** 숫자 → DATA32 (상수면 그대로) */
function toW(u: Unit, a: Arg): Arg {
  if (typeof a === 'number') return Math.trunc(a);
  const t = u.tmp('W');
  u.c.op('MOVEF_32', a, t);
  return t;
}
function toH(u: Unit, a: Arg): Arg {
  if (typeof a === 'number') return Math.max(-32768, Math.min(32767, Math.trunc(a)));
  const t = u.tmp('H');
  u.c.op('MOVEF_16', a, t);
  return t;
}
function toB(u: Unit, a: Arg): Arg {
  if (typeof a === 'number') return Math.max(-128, Math.min(127, Math.trunc(a)));
  const t = u.tmp('B');
  u.c.op('MOVEF_8', a, t);
  return t;
}
/** 실수 lo..hi 로 자르기 */
function clampF(u: Unit, a: Arg, lo: number, hi: number): Arg {
  if (typeof a === 'number') return Math.max(lo, Math.min(hi, a));
  const c = u.c;
  const t = u.tmp('F');
  const l1 = c.label();
  const l2 = c.label();
  c.op('MOVEF_F', a, t);
  c.op('JR_GTEQF', t, lo, { lab: l1 });
  c.op('MOVEF_F', lo, t);
  c.mark(l1);
  c.op('JR_LTEQF', t, hi, { lab: l2 });
  c.op('MOVEF_F', hi, t);
  c.mark(l2);
  return t;
}
function mulF(u: Unit, a: Arg, k: number): Arg {
  if (typeof a === 'number') return a * k;
  const t = u.tmp('F');
  u.c.op('MULF', a, k, t);
  return t;
}
/** 상수 꼴(CALL · 배열 값처럼 꼴을 표에서 모를 때) */
function cf(a: Arg): Arg {
  return typeof a === 'number' ? { c: a, k: 'f' } : a;
}

const CMP = ['CP_EQF', 'CP_NEQF', 'CP_GTF', 'CP_GTEQF', 'CP_LTF', 'CP_LTEQF'];
/** EV3 Lab 비교 방식(0 = · 1 ≠ · 2 > · 3 ≥ · 4 < · 5 ≤) */
function compare(u: Unit, n: BlockNode, x: Arg, thr: Arg, cmpName = 'Comparison'): Var {
  const r = u.out(n, 'Result', 'B');
  if (!u.wired(n, cmpName)) {
    u.c.op(CMP[u.constNum(n, cmpName)] ?? 'CP_EQF', x, thr, r);
    return r;
  }
  // 와이어로 받은 비교 방식 — 실행 중에 고름
  const how = u.inF(n, cmpName);
  const c = u.c;
  const end = c.label();
  const labs = CMP.map(() => c.label());
  CMP.forEach((_, i) => c.op('JR_EQF', how, i, { lab: labs[i] }));
  c.op('MOVE8_8', 0, r);
  c.op('JR', { lab: end });
  CMP.forEach((op, i) => {
    c.mark(labs[i]);
    c.op(op, x, thr, r);
    c.op('JR', { lab: end });
  });
  c.mark(end);
  return r;
}

/** 값이 목록 안에 있는지 — 목록은 상수 배열 */
function inSet(u: Unit, n: BlockNode, x: Arg, name: string): Var {
  const raw = u.constStr(n, name);
  const items = raw
    .replace(/^\[|\]$/g, '')
    .split(/[,;]/)
    .map((s) => Number(s.trim()))
    .filter((v) => Number.isFinite(v));
  const r = u.out(n, 'Result', 'B');
  const c = u.c;
  const yes = c.label();
  const end = c.label();
  for (const v of items) c.op('JR_EQF', x, v, { lab: yes });
  c.op('MOVE8_8', 0, r);
  c.op('JR', { lab: end });
  c.mark(yes);
  c.op('MOVE8_8', 1, r);
  c.mark(end);
  return r;
}

/** 대기 — 조건이 참이 될 때까지 되풀이 */
function waitFor(u: Unit, f: () => Arg): void {
  const c = u.c;
  const top = c.label();
  const end = c.label();
  c.mark(top);
  const r = f();
  c.op('JR_TRUE', r, { lab: end });
  u.interruptCheck();
  c.op('JR', { lab: top });
  c.mark(end);
}

// ── 센서 ─────────────────────────────

/** 센서 값 읽기(READY_SI — 모드가 바뀌면 준비될 때까지 기다림) */
function readSI(u: Unit, n: BlockNode, mode: number, count = 1): Var[] {
  const p = u.port(n, 'Port');
  const vs: Var[] = [];
  for (let i = 0; i < count; i++) vs.push(u.tmp('F'));
  u.c.op('INPUT_DEVICE.READY_SI', p.layer, p.no, 0, mode, ...vs);
  return vs;
}

/** 컬러 센서 RGB(모드 4) — 이어진 칸에 넣고 세 값을 돌려줌 */
function rgbRead(u: Unit, n: BlockNode): Var[] {
  const v = readSI(u, n, 4, 3);
  outs(u, n, [['Red', v[0]], ['Green', v[1]], ['Blue', v[2]]]);
  return v;
}

// ── 카메라(이 웹앱이 더한 블록) ─────────────────────────────

/** Pixy2(레고판) — I2C 주소 1 에 명령을 쓰고 cnt 바이트를 읽어 숫자(F)로. signed 자리는 −128 ~ 127, 나머지 0 ~ 255 */
function pixyAsk(u: Unit, n: BlockNode, out: Arg[], cnt: number, signed: number[] = []): Var[] {
  const p = u.port(n, 'Port');
  const c = u.c;
  const { w, r } = u.cp.iic(typeof p.no === 'number' ? `${p.layer}.${p.no}` : `${p.layer}.wired${n.id}`);
  c.op('ARRAY_WRITE', w, 0, 1);
  out.forEach((x, i) => c.op('ARRAY_WRITE', w, i + 1, x));
  c.op('INPUT_DEVICE.SETUP', p.layer, p.no, 1, 0, out.length + 1, { hnd: w }, cnt, { hnd: r });
  return Array.from({ length: cnt }, (_, i) => {
    const b = u.tmp('B');
    c.op('ARRAY_READ', r, i, b);
    const x = u.tmp('W');
    c.op('MOVE8_32', b, x);
    if (!signed.includes(i)) c.op('AND32', x, 255, x);
    const f = u.tmp('F');
    c.op('MOVE32_F', x, f);
    return f;
  });
}
/** 서명 번호(1 ~ 7) → 명령 바이트 0x51 ~ 0x57 */
function pixySigCmd(u: Unit, n: BlockNode): Arg {
  const v = u.inF(n, 'Signature');
  if (typeof v === 'number') {
    if (v < 1 || v > 7 || v !== Math.round(v)) u.err(n, L('서명 번호는 1 ~ 7 이에요', 'The signature number is 1 to 7'));
    return 0x50 + v;
  }
  const f = u.tmp('F');
  const b = u.tmp('B');
  u.c.op('ADDF', v, 0x50, f);
  u.c.op('MOVEF_8', f, b);
  return b;
}
/** 나가는 칸에 값 넣기(이어져 있을 때만) */
function outs(u: Unit, n: BlockNode, pairs: [string, Arg][]): void {
  for (const [name, v] of pairs) {
    const o = u.outIf(n, name, 'F');
    if (o) u.c.op('MOVEF_F', v, o);
  }
}
const BOX = ['X', 'Y', 'Width', 'Height'];
/** OpenMV — 우리 OpenMV 프로그램의 모드를 EV3 센서처럼 읽음(반올림) */
function omvRead(u: Unit, n: BlockNode, mode: number, cnt: number): Var[] {
  return readSI(u, n, mode, cnt).map((v) => {
    u.c.op('MATH.ROUND', v, v);
    return v;
  });
}
/** 첫째 값이 0 보다 큰지(보이는지) — 비교 블록 결과 */
function seen(u: Unit, n: BlockNode, v: Arg, lo = 0): Var {
  const o = u.out(n, 'Result', 'B');
  u.c.op('CP_GTF', v, lo, o);
  return o;
}
const camCompare = (cond: (u: Unit, n: BlockNode) => Var): Emitter => ({ emit: (u, n) => void cond(u, n), cond, wait: (u, n) => waitFor(u, () => cond(u, n)) });

const CAMERA_EMITTERS: Record<string, Emitter> = {
  Pixy2Signature: {
    emit(u, n) {
      const v = pixyAsk(u, n, [pixySigCmd(u, n)], 5);
      outs(u, n, [['Count', v[0]], ...BOX.map((k, i): [string, Arg] => [k, v[i + 1]])]);
    },
  },
  Pixy2Largest: {
    emit(u, n) {
      const v = pixyAsk(u, n, [0x50], 6);
      u.c.op('MULF', v[1], 256, v[1]);
      u.c.op('ADDF', v[0], v[1], v[0]);
      outs(u, n, [['Signature', v[0]], ...BOX.map((k, i): [string, Arg] => [k, v[i + 2]])]);
    },
  },
  Pixy2ColorCode: {
    emit(u, n) {
      const code = u.constNum(n, 'Code');
      if (!/^[1-7]{2,5}$/.test(String(code))) u.err(n, L('컬러 코드는 12 · 135 처럼 서명 번호(1 ~ 7)를 2 ~ 5 개 이어 적어 주세요', 'Write the color code as 2 to 5 signature numbers (1 to 7) in a row, like 12 or 135'));
      const cc = parseInt(String(code), 8) || 0;
      const v = pixyAsk(u, n, [0x58, cc & 255, cc >> 8], 6, [5]);
      u.c.op('MULF', v[5], 128 / 91, v[5]);
      u.c.op('MATH.ROUND', v[5], v[5]);
      outs(u, n, [['Count', v[0]], ...BOX.map((k, i): [string, Arg] => [k, v[i + 1]]), ['Angle', v[5]]]);
    },
  },
  Pixy2SignatureCompare: camCompare((u, n) => {
    const v = pixyAsk(u, n, [pixySigCmd(u, n)], 5);
    outs(u, n, [['Count', v[0]], ['X', v[1]]]);
    return seen(u, n, v[0]);
  }),
  Pixy2Lamp: {
    emit(u, n) {
      pixyAsk(u, n, [0x62, u.inB(n, 'Lamp')], 1);
    },
  },
  OpenMVBlob: {
    emit(u, n) {
      const v = omvRead(u, n, 0, 5);
      outs(u, n, [['Count', v[0]], ...BOX.map((k, i): [string, Arg] => [k, v[i + 1]])]);
    },
  },
  OpenMVLine: {
    emit(u, n) {
      const v = omvRead(u, n, 1, 3);
      const f = u.outIf(n, 'Found', 'B');
      if (f) u.c.op('CP_GTF', v[0], 0, f);
      outs(u, n, [['Angle', v[1]], ['Offset', v[2]]]);
    },
  },
  OpenMVTag: {
    emit(u, n) {
      const v = omvRead(u, n, 2, 4);
      outs(u, n, [['Number', v[0]], ['X', v[1]], ['Y', v[2]], ['Angle', v[3]]]);
    },
  },
  OpenMVRead: {
    emit(u, n) {
      const v = omvRead(u, n, 3, 8);
      outs(u, n, v.map((x, i): [string, Arg] => ['Value ' + (i + 1), x]));
    },
  },
  OpenMVBlobCompare: camCompare((u, n) => {
    const v = omvRead(u, n, 0, 5);
    outs(u, n, [['Count', v[0]], ['X', v[1]]]);
    return seen(u, n, v[0]);
  }),
  OpenMVLineCompare: camCompare((u, n) => {
    const v = omvRead(u, n, 1, 3);
    outs(u, n, [['Angle', v[1]], ['Offset', v[2]]]);
    return seen(u, n, v[0]);
  }),
  OpenMVTagCompare: camCompare((u, n) => {
    const v = omvRead(u, n, 2, 4);
    outs(u, n, [['X', v[1]]]);
    const o = u.out(n, 'Result', 'B');
    u.c.op('CP_EQF', v[0], u.inF(n, 'Number'), o);
    return o;
  }),
};

/** 측정 블록(값 하나) */
function measure(mode: number, outName: string, scale = 1): Emitter {
  const value = (u: Unit, n: BlockNode): Var => {
    const [v] = readSI(u, n, mode);
    if (scale !== 1) u.c.op('MULF', v, scale, v);
    const o = u.out(n, outName, 'F');
    u.c.op('MOVEF_F', v, o);
    return o;
  };
  return { emit: (u, n) => void value(u, n), value };
}

/** 비교 블록(값 · 기준값) */
function compareBlock(read: (u: Unit, n: BlockNode) => Var, thrName: string, outName: string, cmpName = 'Comparison'): Emitter {
  const cond = (u: Unit, n: BlockNode): Var => {
    const v = read(u, n);
    const o = u.out(n, outName, 'F');
    u.c.op('MOVEF_F', v, o);
    return compare(u, n, o, u.inF(n, thrName), cmpName);
  };
  return { emit: (u, n) => void cond(u, n), cond, wait: (u, n) => waitFor(u, () => cond(u, n)) };
}
const siRead =
  (mode: number) =>
  (u: Unit, n: BlockNode): Var =>
    readSI(u, n, mode)[0];

// 모터 회전 센서
/**
 * 모터가 끝날 때까지 기다림. 데이지체인 브릭(층 1~3)은 펌웨어 OUTPUT_READY 가 바쁨 값을 버려서(lms2012 c_output.c
 * cOutputReady 의 `Bits = 0;`) 기다리지 않음 → OUTPUT_TEST(이건 데이지 바쁨을 읽음)를 되풀이.
 */
function motorWait(u: Unit, p: { layer: number; nos: Arg }): void {
  if (p.layer === 0) {
    u.c.op('OUTPUT_READY', 0, p.nos);
    return;
  }
  const busy = u.tmp('B');
  const top = u.c.label();
  u.c.mark(top);
  u.c.op('OUTPUT_TEST', p.layer, p.nos, busy);
  u.c.op('JR_TRUE', busy, { lab: top });
}

function rotPort(u: Unit, n: BlockNode): { layer: number; no: Arg; nos: Arg } {
  return u.port(n, 'MotorPort');
}
function readDegrees(u: Unit, n: BlockNode): Var {
  const p = rotPort(u, n);
  const w = u.tmp('W');
  const f = u.tmp('F');
  u.c.op('OUTPUT_GET_COUNT', p.layer, p.no, w);
  u.c.op('MOVE32_F', w, f);
  return f;
}
function readRotations(u: Unit, n: BlockNode): Var {
  const f = readDegrees(u, n);
  u.c.op('DIVF', f, 360, f);
  return f;
}
function readSpeed(u: Unit, n: BlockNode): Var {
  const p = rotPort(u, n);
  const s = u.tmp('B');
  const w = u.tmp('W');
  const f = u.tmp('F');
  u.c.op('OUTPUT_READ', p.layer, p.no, s, w);
  u.c.op('MOVE8_F', s, f);
  return f;
}
function rotMeasure(read: (u: Unit, n: BlockNode) => Var, outName: string): Emitter {
  const value = (u: Unit, n: BlockNode): Var => {
    const v = read(u, n);
    const o = u.out(n, outName, 'F');
    u.c.op('MOVEF_F', v, o);
    return o;
  };
  return { emit: (u, n) => void value(u, n), value };
}

// 타이머
function readTimer(u: Unit, n: BlockNode): Var {
  const t = u.cp.timer(u.constNum(n, 'Timer'));
  const now = u.tmp('W');
  const f = u.tmp('F');
  u.c.op('TIMER_READ', now);
  u.c.op('SUB32', now, t, now);
  u.c.op('MOVE32_F', now, f);
  u.c.op('DIVF', f, 1000, f);
  return f;
}

// 터치
function touchState(u: Unit, n: BlockNode): Var {
  return readSI(u, n, 0)[0];
}

// 브릭 버튼 — EV3 Lab 번호(0 없음 · 1 왼쪽 · 2 가운데 · 3 오른쪽 · 4 위 · 5 아래) → 펌웨어 번호
const BTN_FW: Record<number, number> = { 1: 5, 2: 2, 3: 4, 4: 1, 5: 3 };
function buttonValue(u: Unit): Var {
  const c = u.c;
  const v = u.tmp('F');
  const b = u.tmp('B');
  const end = c.label();
  c.op('MOVEF_F', 0, v);
  for (const id of [1, 2, 3, 4, 5]) {
    const no = c.label();
    c.op('UI_BUTTON.PRESSED', BTN_FW[id], b);
    c.op('JR_FALSE', b, { lab: no });
    c.op('MOVEF_F', id, v);
    c.op('JR', { lab: end });
    c.mark(no);
  }
  c.mark(end);
  return v;
}
function buttonCond(u: Unit, n: BlockNode): Var {
  const action = u.constNum(n, 'Action'); // 0 뗌 · 1 누름 · 2 눌렀다 뗌
  const v = buttonValue(u);
  const o = u.outIf(n, 'Value', 'F');
  if (o) u.c.op('MOVEF_F', v, o);
  if (action === 2) {
    // 눌렀다 뗀 버튼 — 펌웨어가 기억한 '누른 적'(GET_BUMBED)
    const raw = u.constStr(n, 'Buttons');
    const ids = raw.replace(/^\[|\]$/g, '').split(/[,;]/).map((s) => Number(s.trim())).filter((x) => BTN_FW[x]);
    const r = u.out(n, 'Result', 'B');
    const b = u.tmp('B');
    const c = u.c;
    const yes = c.label();
    const end = c.label();
    for (const id of ids) {
      c.op('UI_BUTTON.GET_BUMBED', BTN_FW[id], b);
      c.op('JR_TRUE', b, { lab: yes });
    }
    c.op('MOVE8_8', 0, r);
    c.op('JR', { lab: end });
    c.mark(yes);
    c.op('MOVE8_8', 1, r);
    c.mark(end);
    return r;
  }
  const r = inSet(u, n, v, 'Buttons');
  if (action === 0) u.c.op('CP_EQ8', r, 0, r);
  return r;
}

// ── 모터 ─────────────────────────────

function brake(u: Unit, n: BlockNode): Arg {
  return u.inB(n, 'Brake At End');
}

/** 한 모터 — 속도 · 끝(도 · 초 · 무한) */
function motor(kind: 'on' | 'deg' | 'rot' | 'time' | 'stop'): Emitter {
  return {
    emit(u, n) {
      const p = u.port(n, 'MotorPort');
      const c = u.c;
      if (kind === 'stop') {
        c.op('OUTPUT_STOP', p.layer, p.nos, brake(u, n));
        return;
      }
      let speed = clampF(u, u.inF(n, 'Speed'), -100, 100);
      if (kind === 'on') {
        c.op('OUTPUT_SPEED', p.layer, p.nos, toB(u, speed));
        c.op('OUTPUT_START', p.layer, p.nos);
        return;
      }
      if (kind === 'time') {
        const ms = msOf(u, n);
        skipZero(u, ms, () => {
          c.op('OUTPUT_TIME_SPEED', p.layer, p.nos, toB(u, speed), 0, ms, 0, brake(u, n));
          motorWait(u, p);
        });
        return;
      }
      // 도 · 바퀴 — 음수면 방향을 바꿈(펌웨어 STEP 은 양수만), 0 이면 바로 끝(펌웨어는 0 = 계속)
      let deg = kind === 'rot' ? mulF(u, u.inF(n, 'Rotations'), 360) : u.inF(n, 'Degrees');
      [speed, deg] = signFix(u, speed, deg);
      const steps = toW(u, deg);
      skipZero(u, steps, () => {
        c.op('OUTPUT_STEP_SPEED', p.layer, p.nos, toB(u, speed), 0, steps, 0, brake(u, n));
        motorWait(u, p);
      });
    },
  };
}

/** 초 → ms(DATA32), 음수는 0 */
function msOf(u: Unit, n: BlockNode): Arg {
  return toW(u, clampF(u, mulF(u, u.inF(n, 'Seconds'), 1000), 0, 2147483000));
}
/** 정수 값이 0 이면 body 를 건너뜀 — 펌웨어 시간 · 거리 0 은 '계속 돎', EV3 Lab 은 바로 끝 */
function skipZero(u: Unit, v: Arg, body: () => void): void {
  if (typeof v === 'number') {
    if (v !== 0) body();
    return;
  }
  const skip = u.c.label();
  u.c.op('JR_EQ32', v, 0, { lab: skip });
  body();
  u.c.mark(skip);
}

/** 거리가 음수면 속도 부호를 바꾸고 거리는 양수로 */
function signFix(u: Unit, speed: Arg, dist: Arg): [Arg, Arg] {
  if (typeof dist === 'number' && typeof speed === 'number') return dist < 0 ? [-speed, -dist] : [speed, dist];
  const c = u.c;
  const s = u.tmp('F');
  const d = u.tmp('F');
  const ok = c.label();
  c.op('MOVEF_F', speed, s);
  c.op('MOVEF_F', dist, d);
  c.op('JR_GTEQF', d, 0, { lab: ok });
  c.op('MATH.NEGATE', s, s);
  c.op('MATH.NEGATE', d, d);
  c.mark(ok);
  return [s, d];
}

/** 조향 주행 — 조향 s(−100..100) → 펌웨어 turn(−200..200) = 2s. 포트를 큰 번호부터 적었으면 부호를 바꿈 */
function moveSteer(kind: 'on' | 'deg' | 'rot' | 'time' | 'stop'): Emitter {
  return {
    emit(u, n) {
      const p = u.port(n, 'Ports');
      const c = u.c;
      if (kind === 'stop') {
        c.op('OUTPUT_STOP', p.layer, p.nos, brake(u, n));
        return;
      }
      if (p.list.length !== 2) u.err(n, L('조향 주행은 모터 두 개를 골라야 해요', 'Move Steering needs two motors'));
      const flip = p.list[0] > p.list[1] ? -1 : 1;
      let speed = clampF(u, u.inF(n, 'Speed'), -100, 100);
      const turn = toH(u, clampF(u, mulF(u, u.inF(n, 'Steering'), 2 * flip), -200, 200));
      syncRun(u, n, p, kind, speed, turn);
      void speed;
    },
  };
}

function syncRun(
  u: Unit,
  n: BlockNode,
  p: { layer: number; nos: Arg },
  kind: 'on' | 'deg' | 'rot' | 'time',
  speedIn: Arg,
  turn: Arg,
): void {
  const c = u.c;
  let speed = speedIn;
  if (kind === 'on') {
    c.op('OUTPUT_STEP_SYNC', p.layer, p.nos, toB(u, speed), turn, 0, 0);
    return;
  }
  if (kind === 'time') {
    const ms = msOf(u, n);
    skipZero(u, ms, () => {
      c.op('OUTPUT_TIME_SYNC', p.layer, p.nos, toB(u, speed), turn, ms, brake(u, n));
      motorWait(u, p);
    });
    return;
  }
  let deg = kind === 'rot' ? mulF(u, u.inF(n, 'Rotations'), 360) : u.inF(n, 'Degrees');
  [speed, deg] = signFix(u, speed, deg);
  // 거리 0 은 펌웨어에서 '계속' — EV3 Lab 은 바로 끝: 건너뜀(0.4도처럼 정수로 0 이 되는 값도)
  const steps = toW(u, deg);
  skipZero(u, steps, () => {
    c.op('OUTPUT_STEP_SYNC', p.layer, p.nos, toB(u, speed), turn, steps, brake(u, n));
    motorWait(u, p);
  });
}

/** 탱크 주행 — 왼쪽 · 오른쪽 속도 → 빠른 쪽 속도 + turn(느린 쪽 비율) */
function moveTank(kind: 'on' | 'deg' | 'rot' | 'time' | 'stop'): Emitter {
  return {
    emit(u, n) {
      const p = u.port(n, 'Ports');
      const c = u.c;
      if (kind === 'stop') {
        c.op('OUTPUT_STOP', p.layer, p.nos, brake(u, n));
        return;
      }
      if (p.list.length !== 2) u.err(n, L('탱크 주행은 모터 두 개를 골라야 해요', 'Move Tank needs two motors'));
      let l = clampF(u, u.inF(n, 'Speed Left'), -100, 100);
      let r = clampF(u, u.inF(n, 'Speed Right'), -100, 100);
      // 펌웨어 '앞 모터' = 번호가 작은 포트
      if (p.list[0] > p.list[1]) [l, r] = [r, l];
      if (kind === 'on') {
        // 계속 켜기 — 두 모터를 따로 켬
        const a = 1 << Math.min(p.list[0], p.list[1]);
        const b = 1 << Math.max(p.list[0], p.list[1]);
        c.op('OUTPUT_SPEED', p.layer, a, toB(u, l));
        c.op('OUTPUT_SPEED', p.layer, b, toB(u, r));
        c.op('OUTPUT_START', p.layer, p.nos);
        return;
      }
      // turn: |앞| ≥ |뒤| 이면 앞이 기준, turn = 100 − 100·뒤/앞 (0..200)
      //       아니면 뒤가 기준, turn = −(100 − 100·앞/뒤)
      const speed = u.tmp('F');
      const tf = u.tmp('F');
      const al = u.tmp('F');
      const ar = u.tmp('F');
      const back = c.label();
      const done = c.label();
      const zero = c.label();
      c.op('MATH.ABS', l, al);
      c.op('MATH.ABS', r, ar);
      c.op('JR_LTF', al, ar, { lab: back });
      c.op('MOVEF_F', l, speed);
      c.op('JR_EQF', al, 0, { lab: zero });
      c.op('DIVF', r, l, tf);
      c.op('MULF', tf, -100, tf);
      c.op('ADDF', tf, 100, tf);
      c.op('JR', { lab: done });
      c.mark(back);
      c.op('MOVEF_F', r, speed);
      c.op('DIVF', l, r, tf);
      c.op('MULF', tf, 100, tf);
      c.op('SUBF', tf, 100, tf);
      c.op('JR', { lab: done });
      c.mark(zero);
      c.op('MOVEF_F', 0, tf);
      c.mark(done);
      syncRun(u, n, p, kind, speed, toH(u, tf));
    },
  };
}

function rawMotor(): Emitter {
  return {
    emit(u, n) {
      const p = u.port(n, 'MotorPort');
      u.c.op('OUTPUT_POWER', p.layer, p.nos, toB(u, clampF(u, u.inF(n, 'Power'), -100, 100)));
      u.c.op('OUTPUT_START', p.layer, p.nos);
    },
  };
}

// ── 화면 ─────────────────────────────

/** 글자 칸 크기(격자 모드) — 펌웨어 글꼴 너비 · 높이 */
const GRID = { w: 8, h: 10 };

function clear(u: Unit, n: BlockNode): void {
  const cl = u.inB(n, 'Clear Screen');
  if (cl === 0) return;
  const c = u.c;
  const skip = c.label();
  if (cl !== 1) c.op('JR_FALSE', cl, { lab: skip });
  c.op('UI_DRAW.FILLWINDOW', 0, 0, 0);
  c.mark(skip);
}

function color(u: Unit, n: BlockNode): Arg {
  // 반전 = 흰 글자(펌웨어 색 0)
  const inv = u.inB(n, 'Invert Color');
  if (typeof inv === 'number') return inv ? 0 : 1;
  const t = u.tmp('B');
  u.c.op('CP_EQ8', inv, 0, t);
  return t;
}

function displayText(grid: boolean): Emitter {
  return {
    emit(u, n) {
      const c = u.c;
      clear(u, n);
      const size = u.constNum(n, 'Size');
      c.op('UI_DRAW.SELECT_FONT', Math.max(0, Math.min(2, size)));
      const x = grid ? mulF(u, u.inF(n, 'Column'), GRID.w) : u.inF(n, 'X');
      const y = grid ? mulF(u, u.inF(n, 'Row'), GRID.h) : u.inF(n, 'Y');
      c.op('UI_DRAW.TEXT', color(u, n), toH(u, x), toH(u, y), u.inS(n, 'Text'));
      c.op('UI_DRAW.UPDATE');
    },
  };
}

function shape(kind: 'line' | 'circle' | 'rect' | 'point'): Emitter {
  return {
    emit(u, n) {
      const c = u.c;
      clear(u, n);
      const col = color(u, n);
      const fill = kind === 'circle' || kind === 'rect' ? u.inB(n, 'Fill') : 0;
      if (kind === 'line') c.op('UI_DRAW.LINE', col, toH(u, u.inF(n, 'X1')), toH(u, u.inF(n, 'Y1')), toH(u, u.inF(n, 'X2')), toH(u, u.inF(n, 'Y2')));
      else if (kind === 'point') c.op('UI_DRAW.PIXEL', col, toH(u, u.inF(n, 'X')), toH(u, u.inF(n, 'Y')));
      else {
        const draw = (filled: boolean) => {
          if (kind === 'circle') c.op(filled ? 'UI_DRAW.FILLCIRCLE' : 'UI_DRAW.CIRCLE', col, toH(u, u.inF(n, 'X')), toH(u, u.inF(n, 'Y')), toH(u, u.inF(n, 'Radius')));
          else c.op(filled ? 'UI_DRAW.FILLRECT' : 'UI_DRAW.RECT', col, toH(u, u.inF(n, 'X')), toH(u, u.inF(n, 'Y')), toH(u, u.inF(n, 'Width')), toH(u, u.inF(n, 'Height')));
        };
        if (typeof fill === 'number') draw(!!fill);
        else {
          const no = c.label();
          const end = c.label();
          c.op('JR_FALSE', fill, { lab: no });
          draw(true);
          c.op('JR', { lab: end });
          c.mark(no);
          draw(false);
          c.mark(end);
        }
      }
      c.op('UI_DRAW.UPDATE');
    },
  };
}

function displayFile(): Emitter {
  return {
    emit(u, n) {
      const c = u.c;
      clear(u, n);
      const name = u.constStr(n, 'Filename');
      u.cp.files.add(name + '.rgf');
      c.op('UI_DRAW.BMPFILE', 1, toH(u, u.inF(n, 'X')), toH(u, u.inF(n, 'Y')), { str: name });
      c.op('UI_DRAW.UPDATE');
    },
  };
}

// ── 소리 · LED ─────────────────────────────

function vol(u: Unit, n: BlockNode): Arg {
  return toB(u, clampF(u, u.inF(n, 'Volume'), 0, 100));
}
function afterSound(u: Unit, n: BlockNode): void {
  // 재생 방식 0 = 끝날 때까지 기다림 · 1 = 한 번(안 기다림) · 2 = 되풀이
  if (u.constNum(n, 'Play Type') === 0) u.c.op('SOUND_READY');
}
function tone(note: boolean): Emitter {
  return {
    emit(u, n) {
      let freq: Arg;
      if (note) {
        const f = noteFreq(u.constStr(n, 'Note'));
        if (!f) u.err(n, L(`음 이름 '${u.constStr(n, 'Note')}' 를 읽지 못했어요`, `Couldn't read note name '${u.constStr(n, 'Note')}'`));
        freq = f;
      } else freq = u.inF(n, 'Frequency');
      const rep = u.constNum(n, 'Play Type') === 2;
      const ms = rep ? 0 : toH(u, mulF(u, u.inF(n, 'Duration'), 1000));
      u.c.op('SOUND.TONE', vol(u, n), toH(u, freq), ms);
      afterSound(u, n);
    },
  };
}
/** 'A4' · 'C#5' → 주파수(A4 = 440Hz, 평균율) */
export function noteFreq(s: string): number {
  const m = /^([A-G])(#|b)?(\d)$/.exec(s.trim());
  if (!m) return 0;
  const base: Record<string, number> = { C: -9, D: -7, E: -5, F: -4, G: -2, A: 0, B: 2 };
  const semi = base[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + (Number(m[3]) - 4) * 12;
  return Math.round(440 * Math.pow(2, semi / 12));
}
function soundFile(): Emitter {
  return {
    emit(u, n) {
      const name = u.constStr(n, 'Name');
      u.cp.files.add(name + '.rsf');
      const rep = u.constNum(n, 'Play Type') === 2;
      u.c.op(rep ? 'SOUND.REPEAT' : 'SOUND.PLAY', vol(u, n), { str: name });
      afterSound(u, n);
    },
  };
}

/** EV3 Lab LED 색(0 초록 · 1 주황 · 2 빨강) → 펌웨어 무늬 [켜짐, 깜빡임] */
const LED: Record<number, [number, number]> = { 0: [1, 7], 1: [3, 9], 2: [2, 8] };

// ── 데이터 ─────────────────────────────

function bin(op: string): Emitter {
  return {
    emit(u, n) {
      const r = u.out(n, 'Result', 'F');
      u.c.op(op, u.inF(n, 'X'), u.inF(n, 'Y'), r);
    },
  };
}
function math1(sub: string, inName: string, outName: string): Emitter {
  return {
    emit(u, n) {
      const r = u.out(n, outName, 'F');
      u.c.op('MATH.' + sub, u.inF(n, inName), r);
    },
  };
}
function cmp(op: string): Emitter {
  return {
    emit(u, n) {
      const r = u.out(n, 'Result', 'B');
      u.c.op(op, u.inF(n, 'x'), u.inF(n, 'y'), r);
    },
  };
}
function logic(op: string): Emitter {
  return {
    emit(u, n) {
      const r = u.out(n, 'Result', 'B');
      u.c.op(op, u.inB(n, 'A'), u.inB(n, 'B'), r);
    },
  };
}

/** 수식 → 바이트코드 */
function exprCode(u: Unit, n: BlockNode, e: Expr): Arg {
  const c = u.c;
  switch (e.t) {
    case 'num':
      return e.v;
    case 'var':
      return u.inF(n, { a: 'X', b: 'Y', c: 'C', d: 'D' }[e.v]);
    case 'neg': {
      const x = exprCode(u, n, e.e);
      if (typeof x === 'number') return -x;
      const t = u.tmp('F');
      c.op('MATH.NEGATE', x, t);
      return t;
    }
    case 'bin': {
      const l = exprCode(u, n, e.l);
      const r = exprCode(u, n, e.r);
      const t = u.tmp('F');
      const OPS: Record<string, string> = { '+': 'ADDF', '-': 'SUBF', '*': 'MULF', '/': 'DIVF', '%': 'MATH.MOD', '^': 'MATH.POW' };
      c.op(OPS[e.op], l, r, t);
      return t;
    }
    case 'fn': {
      const x = exprCode(u, n, e.e);
      const t = u.tmp('F');
      c.op('MATH.' + e.f.toUpperCase(), x, t);
      return t;
    }
  }
}

// 배열 — 와이어마다 따로 된 배열(값처럼 복사)
function arrIn(u: Unit, n: BlockNode, bool: boolean): Arg {
  return u.in(n, bool ? 'arrayInBoolean' : 'arrayInNumeric', bool ? 'AB' : 'AF');
}
function arrOut(u: Unit, n: BlockNode, bool: boolean): Var {
  return u.out(n, bool ? 'arrayOutBoolean' : 'arrayOutNumeric', bool ? 'AB' : 'AF');
}
function idx(u: Unit, n: BlockNode): Arg {
  return toW(u, u.inF(n, 'Index'));
}

// 변수
function varName(u: Unit, n: BlockNode): string {
  const s = u.constStr(n, 'name');
  if (!s) u.err(n, L('변수 이름이 비어 있어요', 'Variable name is empty'));
  return s;
}
function getVar(vt: 'F' | 'B' | 'S' | 'AF' | 'AB'): Emitter {
  return {
    emit(u, n) {
      const v = u.cp.variable(varName(u, n), vt);
      const o = u.outIf(n, 'valueOut', vt);
      if (o) u.move(v, o, vt);
    },
  };
}
function setVar(vt: 'F' | 'B' | 'S' | 'AF' | 'AB'): Emitter {
  return {
    emit(u, n) {
      const v = u.cp.variable(varName(u, n), vt);
      u.move(u.in(n, 'valueIn', vt), v, vt);
    },
  };
}
function constant(vt: 'F' | 'B' | 'S' | 'AF' | 'AB'): Emitter {
  return {
    emit(u, n) {
      const o = u.outIf(n, 'valueOut', vt);
      if (o) u.move(u.in(n, 'valueIn', vt), o, vt);
    },
  };
}

// ── 적외선 비컨(SEEK 모드 1: 채널마다 방향 · 거리 두 값) · 리모컨(REMOTE 모드 2: 채널마다 버튼) ─────────────
function irCh(u: Unit, n: BlockNode): number {
  if (!u.term(n, 'Channel')) return 1;
  return Math.max(1, Math.min(4, u.constNum(n, 'Channel') || 1));
}
/** 비컨 — 매뉴얼: 못 찾으면 거리 100 · 방향 0 · 감지 거짓(펌웨어는 거리 −128) */
function irSeek(u: Unit, n: BlockNode): { h: Var; d: Var; ok: Var } {
  const ch = irCh(u, n);
  const vs = readSI(u, n, 1, 8);
  const h = u.tmp('F');
  const d = u.tmp('F');
  const ok = u.tmp('B');
  const c = u.c;
  c.op('MOVEF_F', vs[(ch - 1) * 2], h);
  c.op('MOVEF_F', vs[(ch - 1) * 2 + 1], d);
  c.op('CP_GTEQF', d, 0, ok);
  const fine = c.label();
  c.op('JR_TRUE', ok, { lab: fine });
  c.op('MOVEF_F', 100, d);
  c.op('MOVEF_F', 0, h);
  c.mark(fine);
  return { h, d, ok };
}
const irHeading = (u: Unit, n: BlockNode): Var => irSeek(u, n).h;
const irDist = (u: Unit, n: BlockNode): Var => irSeek(u, n).d;
function irButton(u: Unit, n: BlockNode): Var {
  const vs = readSI(u, n, 2, 4);
  return vs[irCh(u, n) - 1];
}

// ── 보정(펌웨어 INPUT_DEVICE.CAL_* — 센서 종류 · 모드마다, 포트와 상관없음) ─────────────
function calibrate(type: number, mode: number, how: 'min' | 'max' | 'reset', inName?: string): Emitter {
  return {
    emit(u, n) {
      if (how === 'reset') {
        u.c.op('INPUT_DEVICE.CAL_DEFAULT', type, mode);
        return;
      }
      const v = toW(u, u.inF(n, inName!));
      u.c.op(how === 'min' ? 'INPUT_DEVICE.CAL_MIN' : 'INPUT_DEVICE.CAL_MAX', type, mode, v);
    },
  };
}

/** 참/거짓 측정(값 ≠ 0) — 초음파 듣기 */
function boolMeasure(mode: number, outName: string): Emitter {
  const cond = (u: Unit, n: BlockNode): Var => {
    const [v] = readSI(u, n, mode);
    const o = u.out(n, outName, 'B');
    u.c.op('CP_NEQF', v, 0, o);
    return o;
  };
  return { emit: (u, n) => void cond(u, n), cond, wait: (u, n) => waitFor(u, () => cond(u, n)) };
}
/** 초음파 고급 — 측정 방식 0 한 번(Ping, 펌웨어 SI 모드) · 1 계속 */
function usAdvanced(cont: number, ping: number, outName: string): Emitter {
  const value = (u: Unit, n: BlockNode): Var => {
    const once = u.wired(n, 'Measuring Mode') ? null : u.constNum(n, 'Measuring Mode') === 0;
    const o = u.out(n, outName, 'F');
    if (once !== null) {
      u.c.op('MOVEF_F', readSI(u, n, once ? ping : cont)[0], o);
      return o;
    }
    const c = u.c;
    const a = c.label();
    const end = c.label();
    c.op('JR_NEQF', u.inF(n, 'Measuring Mode'), 0, { lab: a });
    c.op('MOVEF_F', readSI(u, n, ping)[0], o);
    c.op('JR', { lab: end });
    c.mark(a);
    c.op('MOVEF_F', readSI(u, n, cont)[0], o);
    c.mark(end);
    return o;
  };
  return { emit: (u, n) => void value(u, n), value };
}

// ── 표 ─────────────────────────────

// ── 바뀜 대기(Change) — 기다리기 시작할 때 값을 기억하고, 정한 만큼 바뀌면 끝 ─────────────
/** 방향: 0 늘어남 · 1 줄어듦 · 2 어느 쪽이든 (EV3 Lab 기본 2) */
function changeWait(read: (u: Unit, n: BlockNode) => Var, amountName: string | null, outName: string, fixedDir?: number): Emitter {
  return {
    emit() {},
    wait(u, n) {
      const c = u.c;
      const start = u.tmp('F');
      c.op('MOVEF_F', read(u, n), start);
      const amt = amountName ? u.inF(n, amountName) : 0;
      const dir: Arg = fixedDir !== undefined ? fixedDir : u.wired(n, 'Direction') ? u.inF(n, 'Direction') : u.constNum(n, 'Direction');
      const d = u.tmp('F');
      waitFor(u, () => {
        const v = read(u, n);
        const o = u.outIf(n, outName, 'F');
        if (o) c.op('MOVEF_F', v, o);
        c.op('SUBF', v, start, d);
        const r = u.tmp('B');
        if (!amountName) {
          // 값이 달라지면(색 · 버튼)
          c.op('CP_NEQF', v, start, r);
          return r;
        }
        const up = c.label();
        const down = c.label();
        const done = c.label();
        if (typeof dir === 'number') {
          if (dir === 0) c.op('JR', { lab: up });
          else if (dir === 1) c.op('JR', { lab: down });
        } else {
          c.op('JR_EQF', dir, 0, { lab: up });
          c.op('JR_EQF', dir, 1, { lab: down });
        }
        // 어느 쪽이든 — |차이| ≥ 양
        const a = u.tmp('F');
        c.op('MATH.ABS', d, a);
        c.op('CP_GTEQF', a, amt, r);
        c.op('JR', { lab: done });
        c.mark(up);
        c.op('CP_GTEQF', d, amt, r);
        c.op('JR', { lab: done });
        c.mark(down);
        const neg = u.tmp('F');
        c.op('MATH.NEGATE', d, neg);
        c.op('CP_GTEQF', neg, amt, r);
        c.mark(done);
        return r;
      });
      const res = u.outIf(n, 'Result', 'B');
      if (res) c.op('MOVE8_8', 1, res);
    },
  };
}

// ── 블루투스 메시지(펌웨어 MAILBOX_*) ─────────────
const MB_TYPE: Record<'F' | 'B' | 'S', number> = { F: 3, B: 0, S: 4 };
function boxNo(u: Unit, n: BlockNode, vt: 'F' | 'B' | 'S'): number {
  if (u.wired(n, 'Message Title')) u.err(n, L('메시지 제목에 와이어를 이은 받기는 아직 지원하지 않아요 — 제목을 직접 적어 주세요', 'Receiving with a wired message title is not supported yet — type the title instead'));
  return u.cp.mailbox(u, n, u.constStr(n, 'Message Title'), vt);
}
/** 상자의 지금 값 읽기 */
function boxRead(u: Unit, n: BlockNode, vt: 'F' | 'B' | 'S'): Var {
  const no = boxNo(u, n, vt);
  const c = u.c;
  if (vt === 'S') {
    const buf = u.cp.mailBuf();
    c.op('MAILBOX_READ', no, 250, buf);
    // 우리 글 칸(64 바이트)보다 긴 글은 자름
    c.op('MOVE8_8', 0, { g: buf.g, off: buf.off + STR_LEN - 1, ty: 'b', size: 1 } as Var);
    const t = u.tmp('S');
    c.op('STRINGS.DUPLICATE', buf, t);
    return t;
  }
  const t = u.tmp(vt);
  c.op('MAILBOX_READ', no, vt === 'F' ? 4 : 1, t);
  return t;
}
/** 새 메시지가 왔는가(읽으면 '안 옴'으로 돌아감) */
function boxNew(u: Unit, n: BlockNode, vt: 'F' | 'B' | 'S'): Var {
  const busy = u.tmp('B');
  const r = u.tmp('B');
  u.c.op('MAILBOX_TEST', boxNo(u, n, vt), busy);
  u.c.op('CP_EQ8', busy, 0, r);
  return r;
}
function sendBlock(vt: 'F' | 'B' | 'S'): Emitter {
  return {
    emit(u, n) {
      const brick = u.inS(n, 'Receiving Brick Name');
      const title = u.inS(n, 'Message Title');
      const v = vt === 'F' ? u.inF(n, 'SentMessage') : vt === 'B' ? u.inB(n, 'SentMessage') : u.inS(n, 'SentMessage');
      u.c.op('MAILBOX_WRITE', brick, 2, title, MB_TYPE[vt], vt === 'F' ? cf(v) : v);
    },
  };
}
function receiveBlock(vt: 'F' | 'B' | 'S'): Emitter {
  const value = (u: Unit, n: BlockNode): Var => {
    const v = boxRead(u, n, vt);
    const o = u.out(n, 'ReceivedMessage', vt);
    u.move(v, o, vt);
    return o;
  };
  return { emit: (u, n) => void value(u, n), value: vt === 'F' ? value : undefined };
}
/** 메시지 비교 — 값 · 결과(스위치 · 루프 끝 · 대기) */
function messageCompare(vt: 'F' | 'B' | 'S'): Emitter {
  const cond = (u: Unit, n: BlockNode): Var => {
    const v = boxRead(u, n, vt);
    const o = u.outIf(n, 'ReceivedMessage', vt);
    if (o) u.move(v, o, vt);
    if (vt === 'F') return compare(u, n, v, u.inF(n, 'Threshold'));
    const r = u.out(n, 'Result', 'B');
    if (vt === 'B') {
      u.c.op('MOVE8_8', v, r);
      return r;
    }
    u.c.op('STRINGS.COMPARE', v, u.inS(n, 'ComparisonText'), r);
    // Comparison2: 0 같음 · 1 다름
    if (u.wired(n, 'Comparison2') || u.constNum(n, 'Comparison2') === 1) {
      const how = u.inF(n, 'Comparison2');
      const keep = u.c.label();
      if (typeof how !== 'number') u.c.op('JR_EQF', how, 0, { lab: keep });
      u.c.op('CP_EQ8', r, 0, r);
      u.c.mark(keep);
    }
    return r;
  };
  return { emit: (u, n) => void cond(u, n), cond, wait: (u, n) => waitFor(u, () => cond(u, n)) };
}
/** 새 메시지(Update) — 기다리기는 새 메시지가 올 때까지, 조건은 '새로 왔음' */
function messageUpdate(vt: 'F' | 'B' | 'S'): Emitter {
  const cond = (u: Unit, n: BlockNode): Var => {
    const r = u.out(n, 'Result', 'B');
    u.c.op('MOVE8_8', boxNew(u, n, vt), r);
    const v = boxRead(u, n, vt);
    const o = u.outIf(n, 'ReceivedMessage', vt);
    if (o) u.move(v, o, vt);
    return r;
  };
  return {
    emit: (u, n) => void cond(u, n),
    cond,
    wait(u, n) {
      waitFor(u, () => boxNew(u, n, vt));
      const v = boxRead(u, n, vt);
      const o = u.outIf(n, 'ReceivedMessage', vt);
      if (o) u.move(v, o, vt);
      const r = u.outIf(n, 'Result', 'B');
      if (r) u.c.op('MOVE8_8', 1, r);
    },
  };
}
/** 메시지 값 바뀜(Change) */
function messageChange(vt: 'F' | 'B' | 'S'): Emitter {
  if (vt === 'F') return changeWait((u, n) => boxRead(u, n, 'F'), 'Change', 'ReceivedMessage');
  return {
    emit() {},
    wait(u, n) {
      const c = u.c;
      const start = u.tmp(vt);
      u.move(boxRead(u, n, vt), start, vt);
      waitFor(u, () => {
        const v = boxRead(u, n, vt);
        const r = u.tmp('B');
        if (vt === 'S') {
          c.op('STRINGS.COMPARE', v, start, r);
          c.op('CP_EQ8', r, 0, r);
        } else c.op('CP_NEQ8', v, start, r);
        const o = u.outIf(n, 'ReceivedMessage', vt);
        if (o) u.move(v, o, vt);
        return r;
      });
      const res = u.outIf(n, 'Result', 'B');
      if (res) c.op('MOVE8_8', 1, res);
    },
  };
}

// ── 파일(펌웨어 FILE.*) — 프로그램 폴더 안, 확장자가 없으면 .rtf(EV3 Lab 과 같게) ─────────────
const FILE_DEL = 6; // 줄바꿈(LF)으로 값을 나눔
interface FileRef {
  /** 이름 인자(상수 글 또는 실행 중 만든 글) */
  name: Arg;
  h: Var;
  mode: Var;
  /** 와이어로 받은 이름 — 지금 연 파일 이름 자리 */
  cur?: Var;
}
function fileOf(u: Unit, n: BlockNode): FileRef {
  if (u.wired(n, 'FileName')) {
    // 실행 중에 정해지는 이름 — 핸들 하나를 같이 쓰고, 이름이 바뀌면 닫고 다시 엶
    const f = u.cp.file('\u0000wired');
    const full = u.tmp('S');
    u.c.op('STRINGS.ADD', u.inS(n, 'FileName'), { str: '.rtf' }, full);
    return { name: full, h: f.h, mode: f.mode, cur: u.cp.fileName() };
  }
  let name = u.constStr(n, 'FileName').trim() || 'abc';
  if (!/\.[A-Za-z0-9]{1,4}$/.test(name)) name += '.rtf';
  return { name: { str: name }, ...u.cp.file(name) };
}
/** 같은 파일인가(와이어 이름) → 결과 B */
function sameFile(u: Unit, f: FileRef): Var | null {
  if (!f.cur) return null;
  const r = u.tmp('B');
  u.c.op('STRINGS.COMPARE', f.name, f.cur, r);
  return r;
}
/** 원하는 방식(1 읽기 · 2 쓰기)으로 열려 있게 — 다른 방식 · 다른 이름이면 닫고 다시 엶 */
function fileEnsure(u: Unit, n: BlockNode, want: 1 | 2): Var {
  const f = fileOf(u, n);
  const c = u.c;
  const ok = c.label();
  const open = c.label();
  const reopen = c.label();
  const same = sameFile(u, f);
  if (same) c.op('JR_FALSE', same, { lab: reopen });
  c.op('JR_EQ8', f.mode, want, { lab: ok });
  c.mark(reopen);
  c.op('JR_EQ8', f.mode, 0, { lab: open });
  c.op('FILE.CLOSE', f.h);
  c.mark(open);
  if (want === 1) c.op('FILE.OPEN_READ', f.name, f.h, u.tmp('W'));
  else c.op('FILE.OPEN_APPEND', f.name, f.h);
  c.op('MOVE8_8', want, f.mode);
  if (f.cur) c.op('STRINGS.DUPLICATE', f.name, f.cur);
  c.mark(ok);
  return f.h;
}
function fileClose(u: Unit, n: BlockNode): FileRef {
  const f = fileOf(u, n);
  const c = u.c;
  const skip = c.label();
  c.op('JR_EQ8', f.mode, 0, { lab: skip });
  const same = sameFile(u, f);
  if (same) c.op('JR_FALSE', same, { lab: skip });
  c.op('FILE.CLOSE', f.h);
  c.op('MOVE8_8', 0, f.mode);
  c.mark(skip);
  return f;
}

// ── 블루투스 연결(펌웨어 COM_SET) ─────────────
const HW_BT = 2;

export const BLOCKS: Record<string, Emitter> = {
  ...CAMERA_EMITTERS,
  StartBlockTest: { emit() {} },

  // 모터
  MotorUnlimited: motor('on'),
  MotorDistance: motor('deg'),
  MotorDistanceRotations: motor('rot'),
  MotorTime: motor('time'),
  MotorStop: motor('stop'),
  MediumMotorUnlimited: motor('on'),
  MediumMotorDistance: motor('deg'),
  MediumMotorDistanceRotations: motor('rot'),
  MediumMotorTime: motor('time'),
  MediumMotorStop: motor('stop'),
  MoveUnlimited: moveSteer('on'),
  MoveDistance: moveSteer('deg'),
  MoveDistanceRotations: moveSteer('rot'),
  MoveTime: moveSteer('time'),
  MoveStop: moveSteer('stop'),
  MoveTankMode: moveTank('on'),
  MoveTankDistance: moveTank('deg'),
  MoveTankDistanceRotations: moveTank('rot'),
  MoveTankTime: moveTank('time'),
  MoveTankStop: moveTank('stop'),
  RawMotorOn: rawMotor(),

  // 회전 센서
  RotationValue: rotMeasure(readDegrees, 'Degrees'),
  RotationValueRotations: rotMeasure(readRotations, 'Rotations'),
  MotorSpeedSensor: rotMeasure(readSpeed, 'Speed'),
  RotationDegreesCompare: compareBlock(readDegrees, 'ThresholdDegrees', 'Degrees'),
  RotationRotationsCompare: compareBlock(readRotations, 'ThresholdRotations', 'Rotations'),
  MotorSpeedCompare: compareBlock(readSpeed, 'ThresholdSpeed', 'Speed'),
  RotationReset: {
    emit(u, n) {
      const p = rotPort(u, n);
      u.c.op('OUTPUT_CLR_COUNT', p.layer, p.nos);
    },
  },

  // 컬러 센서(모드 0 반사 · 1 주변 · 2 색)
  ColorReflectedIntensity: measure(0, 'Value'),
  ColorAmbientIntensity: measure(1, 'Value'),
  ColorValue: measure(2, 'Color'),
  ColorReflectedIntensityCompare: compareBlock(siRead(0), 'Threshold', 'Value'),
  ColorAmbientIntensityCompare: compareBlock(siRead(1), 'Threshold', 'Value'),
  ColorCompare: (() => {
    const cond = (u: Unit, n: BlockNode): Var => {
      const v = siRead(2)(u, n);
      const o = u.outIf(n, 'Color', 'F');
      if (o) u.c.op('MOVEF_F', v, o);
      return inSet(u, n, v, 'Set of colors');
    };
    return { emit: (u: Unit, n: BlockNode) => void cond(u, n), cond, wait: (u: Unit, n: BlockNode) => waitFor(u, () => cond(u, n)) };
  })(),

  // 추가 블록: RGB 컬러 센서(모드 4 빨강 · 초록 · 파랑 센서 값 그대로, 모드 3 반사광 원래 값)
  ColorSensorRGBValue: { emit: (u, n) => void rgbRead(u, n) },
  ColorSensorRGBDect: {
    emit(u, n) {
      const v = rgbRead(u, n);
      const err = u.inF(n, 'Error_Amount');
      const o = u.out(n, 'Result', 'B');
      const c = u.c;
      const end = c.label();
      c.op('MOVE8_8', 0, o);
      ['Red_Range', 'Green_Range', 'Blue_Range'].forEach((k, i) => {
        // 기준 − 차이 ≤ 값 ≤ 기준 + 차이
        const ref = u.inF(n, k);
        const t = u.tmp('F');
        c.op('SUBF', ref, err, t);
        c.op('JR_LTF', v[i], t, { lab: end });
        c.op('ADDF', ref, err, t);
        c.op('JR_GTF', v[i], t, { lab: end });
      });
      c.op('MOVE8_8', 1, o);
      c.mark(end);
    },
  },
  ColorSensorRawValue: {
    emit(u, n) {
      const p = u.port(n, 'Port');
      const x = u.tmp('W');
      u.c.op('INPUT_DEVICE.READY_RAW', p.layer, p.no, 0, 3, x);
      u.c.op('MOVE32_F', x, u.out(n, 'RawValue', 'F'));
    },
  },

  // 자이로(모드 0 각도 · 1 속도 · 3 각도와 속도)
  GyroDegrees: measure(0, 'Angle'),
  GyroRate: measure(1, 'Rate'),
  GyroAngleAndRate: {
    emit(u, n) {
      const [a, r] = readSI(u, n, 3, 2);
      const oa = u.outIf(n, 'Angle', 'F');
      const or = u.outIf(n, 'Rate', 'F');
      if (oa) u.c.op('MOVEF_F', a, oa);
      if (or) u.c.op('MOVEF_F', r, or);
    },
  },
  GyroAngleCompare: compareBlock(siRead(0), 'Threshold', 'Angle'),
  GyroRateCompare: compareBlock(siRead(1), 'Threshold', 'Rate'),
  GyroReset: {
    // 펌웨어에 각도 0 으로 맞추는 명령이 없음 — 속도 모드로 갔다가 각도 모드로 돌아오면 센서가 0 부터 셈
    emit(u, n) {
      readSI(u, n, 1);
      readSI(u, n, 0);
    },
  },

  // 초음파 · 적외선
  DistanceCM: measure(0, 'Distance'),
  DistanceInches: measure(1, 'DistanceInches'),
  DistanceCMCompare: compareBlock(siRead(0), 'Threshold', 'Distance'),
  DistanceInchesCompare: compareBlock(siRead(1), 'Threshold', 'DistanceInches'),
  IRProximity: measure(0, 'Proximity'),
  IRProximityCompare: compareBlock(siRead(0), 'Threshold', 'Proximity'),
  IRRemote: (() => {
    const value = (u: Unit, n: BlockNode): Var => {
      const o = u.out(n, 'Button', 'F');
      u.c.op('MOVEF_F', irButton(u, n), o);
      return o;
    };
    return { emit: (u: Unit, n: BlockNode) => void value(u, n), value };
  })(),
  IRRemoteCompare: {
    emit(u, n) {
      BLOCKS.IRRemoteCompare.cond!(u, n);
    },
    cond(u, n) {
      const v = irButton(u, n);
      const o = u.outIf(n, 'Button', 'F');
      if (o) u.c.op('MOVEF_F', v, o);
      return inSet(u, n, v, 'Set of remote button IDs');
    },
    wait(u, n) {
      waitFor(u, () => BLOCKS.IRRemoteCompare.cond!(u, n));
    },
  },
  IRRemoteChange: changeWait(irButton, null, 'Button'),
  IRSeeker: {
    emit(u, n) {
      const { h, d, ok } = irSeek(u, n);
      const oh = u.outIf(n, 'Heading', 'F');
      const od = u.outIf(n, 'Proximity', 'F');
      const ov = u.outIf(n, 'Valid', 'B');
      if (oh) u.c.op('MOVEF_F', h, oh);
      if (od) u.c.op('MOVEF_F', d, od);
      if (ov) u.c.op('MOVE8_8', ok, ov);
    },
  },
  IRSeekerDataloggingHeading: rotMeasure(irHeading, 'Heading'),
  IRSeekerDataloggingProximity: rotMeasure(irDist, 'Proximity'),
  IRTrackerCompareHeading: compareBlock(irHeading, 'HeadingThreshold', 'Heading'),
  IRTrackerCompareProximity: compareBlock(irDist, 'Threshold', 'Proximity'),
  IRTrackerChangeHeading: changeWait(irHeading, 'HeadingAmount', 'Heading'),
  IRTrackerChangeProximity: changeWait(irDist, 'Amount', 'Proximity'),

  // 초음파 듣기 · 고급(펌웨어 모드 0 cm · 1 inch · 2 듣기 · 3 cm 한 번 · 4 inch 한 번)
  DistanceListen: boolMeasure(2, 'Heard'),
  DistanceListenCompare: boolMeasure(2, 'Heard'),
  AdvDistanceCM: usAdvanced(0, 3, 'Distance'),
  AdvDistanceInches: usAdvanced(1, 4, 'DistanceInches'),

  // 컬러 센서 보정(종류 29, 반사광 모드 0)
  ColorCalibrateMin: calibrate(29, 0, 'min', 'CalibrateValueMin'),
  ColorCalibrateMax: calibrate(29, 0, 'max', 'CalibrateValueMax'),
  ColorCalibrateDefault: calibrate(29, 0, 'reset'),

  // NXT 온도 센서(종류 6 — 모드 0 °C · 1 °F)
  TemperatureValueCelsius: measure(0, 'Celsius'),
  TemperatureValueFahrenheit: measure(1, 'Fahrenheit'),
  TemperatureCompareCelsius: compareBlock(siRead(0), 'ThresholdC', 'Celsius'),
  TemperatureCompareFahrenheit: compareBlock(siRead(1), 'ThresholdF', 'Fahrenheit'),
  TemperatureChangeCelsius: changeWait(siRead(0), 'AmountC', 'Celsius'),
  TemperatureChangeFahrenheit: changeWait(siRead(1), 'Amount', 'Fahrenheit'),

  // 에너지 미터(종류 99 — 모드 0 들어오는 V · 1 들어오는 A · 2 나가는 V · 3 나가는 A · 4 J · 5 들어오는 W · 6 나가는 W)
  EnergyMeterInVoltage: measure(0, 'Volts'),
  EnergyMeterInCurrent: measure(1, 'Current'),
  EnergyMeterInWattage: measure(5, 'Watts'),
  EnergyMeterOutVoltage: measure(2, 'Volts'),
  EnergyMeterOutCurrent: measure(3, 'Current'),
  EnergyMeterOutWattage: measure(6, 'Watts'),
  EnergyMeterJoule: measure(4, 'Joule'),
  EnergyMeterCompareInVoltage: compareBlock(siRead(0), 'ThresholdVolt', 'Volts'),
  EnergyMeterCompareInCurrent: compareBlock(siRead(1), 'ThresholdCurr', 'Current'),
  EnergyMeterCompareInWatt: compareBlock(siRead(5), 'ThresholdWatt', 'Watts'),
  EnergyMeterCompareOutVoltage: compareBlock(siRead(2), 'ThresholdVolt', 'Volts', 'ComparisonOut'),
  EnergyMeterCompareOutCurrent: compareBlock(siRead(3), 'ThresholdCurr', 'Current', 'ComparisonOut'),
  EnergyMeterCompareOutWatt: compareBlock(siRead(6), 'ThresholdWatt', 'Watts', 'ComparisonOut'),
  EnergyMeterCompareJoule: compareBlock(siRead(4), 'ThresholdJoule', 'Joule'),
  EnergyMeterChangeInVoltage: changeWait(siRead(0), 'AmountVolt', 'Volts'),
  EnergyMeterChangeInCurrent: changeWait(siRead(1), 'AmountCurr', 'Current'),
  EnergyMeterChangeInWatt: changeWait(siRead(5), 'AmountWatt', 'Watts'),
  EnergyMeterChangeOutVoltage: changeWait(siRead(2), 'AmountVolt', 'Volts'),
  EnergyMeterChangeOutCurrent: changeWait(siRead(3), 'AmountCurr', 'Current'),
  EnergyMeterChangeOutWatt: changeWait(siRead(6), 'AmountWatt', 'Watts'),
  EnergyMeterChangeJoule: changeWait(siRead(4), 'Amount', 'Joule'),

  // NXT 소리 센서(종류 3 — 모드 0 dB · 1 dBA)
  VolumeValue: measure(0, 'Value'),
  VolumeValuedBa: measure(1, 'ValuedBa'),
  VolumeCompare: compareBlock(siRead(0), 'Threshold Value', 'Value'),
  VolumeCompareDBA: compareBlock(siRead(1), 'Threshold Value', 'ValuedBa'),
  DeltaWaitVolume: changeWait(siRead(0), 'Change', 'Value'),
  DeltaWaitVolumedBa: changeWait(siRead(1), 'Change', 'ValuedBa'),
  SoundCalibrateMin: calibrate(3, 0, 'min', 'CalibrateValueMin'),
  SoundCalibrateMax: calibrate(3, 0, 'max', 'CalibrateValueMax'),
  SoundCalibrateDefault: calibrate(3, 0, 'reset'),

  // 터치(0 뗌 · 1 누름 · 2 눌렀다 뗌)
  TouchValue: {
    emit(u, n) {
      const v = touchState(u, n);
      const o = u.out(n, 'State', 'B');
      u.c.op('CP_NEQF', v, 0, o);
    },
  },
  TouchCompare: {
    emit(u, n) {
      BLOCKS.TouchCompare.cond!(u, n);
    },
    cond(u, n) {
      const how = u.constNum(n, 'Pressed, Released or Bumped');
      const v = touchState(u, n);
      const o = u.outIf(n, 'Value', 'F');
      if (o) u.c.op('MOVEF_F', v, o);
      const r = u.out(n, 'Result', 'B');
      if (how === 2) {
        const p = u.port(n, 'Port');
        const b = u.tmp('F');
        u.c.op('INPUT_DEVICE.GET_BUMPS', p.layer, p.no, b);
        u.c.op('CP_GTF', b, 0, r);
        const no = u.c.label();
        u.c.op('JR_FALSE', r, { lab: no });
        u.c.op('INPUT_DEVICE.CLR_CHANGES', p.layer, p.no);
        if (o) u.c.op('MOVEF_F', 2, o); // 매뉴얼: 0 뗌 · 1 누름 · 2 눌렀다 뗌
        u.c.mark(no);
      } else u.c.op(how === 0 ? 'CP_EQF' : 'CP_NEQF', v, 0, r);
      return r;
    },
    wait(u, n) {
      if (u.constNum(n, 'Pressed, Released or Bumped') === 2) {
        const p = u.port(n, 'Port');
        u.c.op('INPUT_DEVICE.CLR_CHANGES', p.layer, p.no);
      }
      waitFor(u, () => BLOCKS.TouchCompare.cond!(u, n));
    },
  },

  // 브릭 버튼
  ButtonValue: (() => {
    const value = (u: Unit, n: BlockNode): Var => {
      const v = buttonValue(u);
      const o = u.out(n, 'Value', 'F');
      u.c.op('MOVEF_F', v, o);
      return o;
    };
    return { emit: (u: Unit, n: BlockNode) => void value(u, n), value };
  })(),
  ButtonCompare: {
    emit: (u, n) => void buttonCond(u, n),
    cond: buttonCond,
    wait(u, n) {
      if (u.constNum(n, 'Action') === 2) u.c.op('UI_BUTTON.FLUSH');
      waitFor(u, () => buttonCond(u, n));
    },
  },

  // 타이머
  TimerReset: {
    emit(u, n) {
      u.c.op('TIMER_READ', u.cp.timer(u.constNum(n, 'Timer')));
    },
  },
  TimerValue: rotMeasure(readTimer, 'Timer Value'),
  TimerCompare: compareBlock(readTimer, 'Threshold', 'Timer Value'),
  TimeCompare: {
    emit() {},
    wait(u, n) {
      const c = u.c;
      const ms = toW(u, mulF(u, u.inF(n, 'How Long'), 1000));
      if (!u.loops.some((l) => l.flag)) {
        const t = u.tmp('W');
        c.op('TIMER_WAIT', ms, t);
        c.op('TIMER_READY', t);
        return;
      }
      // 루프 인터럽트가 걸릴 수 있으면 조금씩 기다림
      const t0 = u.tmp('W');
      const now = u.tmp('W');
      c.op('TIMER_READ', t0);
      waitFor(u, () => {
        const r = u.tmp('B');
        c.op('TIMER_READ', now);
        c.op('SUB32', now, t0, now);
        c.op('CP_GTEQ32', now, ms, r);
        return r;
      });
    },
  },

  // 화면
  DisplayString: displayText(false),
  DisplayStringGrid: displayText(true),
  DisplayClear: {
    emit(u) {
      u.c.op('UI_DRAW.FILLWINDOW', 0, 0, 0);
      u.c.op('UI_DRAW.UPDATE');
    },
  },
  DisplayLine: shape('line'),
  DisplayCircle: shape('circle'),
  DisplayRect: shape('rect'),
  DisplayPoint: shape('point'),
  DisplayFile: displayFile(),

  // 소리
  PlayTone: tone(false),
  PlayNote: tone(true),
  PlaySoundFile: soundFile(),
  PlaySoundStop: {
    emit(u) {
      u.c.op('SOUND.BREAK');
    },
  },

  // LED
  LedOn: {
    emit(u, n) {
      const col = LED[u.constNum(n, 'Color')] ?? LED[0];
      const pulse = u.inB(n, 'Pulse');
      if (typeof pulse === 'number') u.c.op('UI_WRITE.LED', col[pulse ? 1 : 0]);
      else {
        const c = u.c;
        const no = c.label();
        const end = c.label();
        c.op('JR_FALSE', pulse, { lab: no });
        c.op('UI_WRITE.LED', col[1]);
        c.op('JR', { lab: end });
        c.mark(no);
        c.op('UI_WRITE.LED', col[0]);
        c.mark(end);
      }
    },
  },
  LedOff: {
    emit(u) {
      u.c.op('UI_WRITE.LED', 0);
    },
  },
  LedReset: {
    emit(u) {
      u.c.op('UI_WRITE.LED', 1);
    },
  },

  // 계산
  Arithmetic_Add: bin('ADDF'),
  Arithmetic_Subtract: bin('SUBF'),
  Arithmetic_Multiply: bin('MULF'),
  Arithmetic_Divide: bin('DIVF'),
  Arithmetic_AbsoluteValue: math1('ABS', 'X', 'Result'),
  Arithmetic_SquareRoot: math1('SQRT', 'X', 'Result'),
  Arithmetic_Power: {
    emit(u, n) {
      const r = u.out(n, 'Result', 'F');
      u.c.op('MATH.POW', u.inF(n, 'Base'), u.inF(n, 'Exponent'), r);
    },
  },
  MathEquation: {
    emit(u, n) {
      const src = u.constStr(n, 'Equation');
      let e: Expr;
      try {
        e = parseExpr(src);
      } catch (err) {
        if (err instanceof ExprError) u.err(n, err.message);
        throw err;
      }
      const v = exprCode(u, n, e);
      const r = u.out(n, 'Result', 'F');
      u.c.op('MOVEF_F', v, r);
    },
  },
  Round_Nearest: math1('ROUND', 'Input', 'Output Result'),
  Round_Up: math1('CEIL', 'Input', 'Output Result'),
  Round_Down: math1('FLOOR', 'Input', 'Output Result'),
  Round_Truncate: {
    emit(u, n) {
      const r = u.out(n, 'Output Result', 'F');
      u.c.op('MATH.TRUNC', u.inF(n, 'Input'), toB(u, u.inF(n, 'Number of Decimals')), r);
    },
  },
  Comparison_Equal: cmp('CP_EQF'),
  Comparison_NotEqual: cmp('CP_NEQF'),
  Comparison_Greater: cmp('CP_GTF'),
  Comparison_GreaterEqual: cmp('CP_GTEQF'),
  Comparison_Less: cmp('CP_LTF'),
  Comparison_LessEqual: cmp('CP_LTEQF'),
  Boolean_And: logic('AND8'),
  Boolean_Or: logic('OR8'),
  Boolean_XOr: logic('XOR8'),
  Boolean_Not: {
    emit(u, n) {
      const r = u.out(n, 'Result', 'B');
      u.c.op('CP_EQ8', u.inB(n, 'A'), 0, r);
    },
  },
  InsideRange: range(false),
  OutsideRange: range(true),
  RandomSingle: {
    emit(u, n) {
      const h = u.tmp('H');
      const r = u.out(n, 'Number', 'F');
      u.c.op('RANDOM', toH(u, u.inF(n, 'Lower')), toH(u, u.inF(n, 'Upper')), h);
      u.c.op('MOVE16_F', h, r);
    },
  },
  RandomBoolean: {
    emit(u, n) {
      const h = u.tmp('H');
      const f = u.tmp('F');
      const r = u.out(n, 'Result', 'B');
      u.c.op('RANDOM', 0, 99, h);
      u.c.op('MOVE16_F', h, f);
      u.c.op('CP_LTF', f, u.inF(n, 'Percent True'), r);
    },
  },
  ConcatenateStrings: {
    emit(u, n) {
      const r = u.out(n, 'Result', 'S');
      const t = u.tmp('S');
      u.c.op('STRINGS.ADD', u.inS(n, 'A'), u.inS(n, 'B'), t);
      u.c.op('STRINGS.ADD', t, u.inS(n, 'C'), r);
    },
  },

  // 배열
  ArrayBuild: arrAppend(false),
  ArrayBuildBoolean: arrAppend(true),
  ArrayReadAtIndex: arrRead(false),
  ArrayReadAtIndexBoolean: arrRead(true),
  ArrayWriteAtIndex: arrWrite(false),
  ArrayWriteAtIndexBoolean: arrWrite(true),
  ArrayGetSize: arrSize(false),
  ArrayGetSizeBoolean: arrSize(true),

  // 변수 · 상수
  GlobalGetSingle: getVar('F'),
  GlobalGetBoolean: getVar('B'),
  GlobalGetString: getVar('S'),
  GlobalGetNumericArray: getVar('AF'),
  GlobalGetBooleanArray: getVar('AB'),
  GlobalSetSingle: setVar('F'),
  GlobalSetBoolean: setVar('B'),
  GlobalSetString: setVar('S'),
  GlobalSetNumericArray: setVar('AF'),
  GlobalSetBooleanArray: setVar('AB'),
  GlobalConstSingle: constant('F'),
  GlobalConstBoolean: constant('B'),
  GlobalConstString: constant('S'),
  GlobalConstNumericArray: constant('AF'),
  GlobalConstBooleanArray: constant('AB'),

  // 흐름
  ToggleInterrupt: {
    emit(u, n) {
      const name = u.constStr(n, 'InterruptName');
      const flag = u.cp.interruptFlag(name);
      u.c.op('MOVE8_8', 1, flag);
      // 같은 프로그램의 둘러싼 루프면 바로 그 끝으로
      const own = [...u.loops].reverse().find((l) => l.name === name);
      if (own) u.c.op('JR', { lab: own.exit });
    },
  },
  InvertMotor: {
    emit(u, n) {
      const p = u.port(n, 'MotorPort');
      const inv = u.inB(n, 'Invert');
      // 펌웨어 극성: −1 거꾸로 · 1 원래대로
      let pol: Arg;
      if (typeof inv === 'number') pol = inv ? -1 : 1;
      else {
        const f = u.tmp('F');
        u.c.op('MOVE8_F', inv, f);
        u.c.op('MULF', f, -2, f);
        u.c.op('ADDF', f, 1, f);
        pol = toB(u, f);
      }
      u.c.op('OUTPUT_POLARITY', p.layer, p.nos, pol);
    },
  },
  RawSensorValue: {
    emit(u, n) {
      const p = u.port(n, 'Port Number');
      const w = u.tmp('W');
      u.c.op('INPUT_DEVICE.GET_RAW', p.layer, p.no, w);
      const o = u.outIf(n, 'Raw Value', 'F');
      if (o) u.c.op('MOVE32_F', w, o);
    },
  },
  StopBlock: {
    emit(u) {
      // 프로그램 끝 — 모든 모터를 멈추고(EV3 Lab 과 같게) 프로그램 멈춤
      u.c.op('OUTPUT_STOP', 0, 15, 0);
      u.c.op('PROGRAM_STOP', -1);
    },
  },
  KeepAlive: {
    emit(u, n) {
      const b = u.tmp('B');
      u.c.op('KEEP_ALIVE', b);
      const o = u.outIf(n, 'Time until sleep (ms)', 'F');
      if (o) {
        u.c.op('MOVE8_F', b, o);
        u.c.op('MULF', o, 60000, o);
      }
    },
  },

  // ── 2순위: 바뀜 대기
  DeltaWaitGyroAngle: changeWait(siRead(0), 'Change', 'Angle'),
  DeltaWaitGyroRate: changeWait(siRead(1), 'Change', 'Rate'),
  RotationDegreesChange: changeWait(readDegrees, 'Amount', 'Degrees'),
  RotationRotationsChange: changeWait(readRotations, 'AmountRotations', 'Rotations'),
  MotorSpeedChange: changeWait(readSpeed, 'Amount', 'Speed'),
  ColorReflectedIntensityChange: changeWait(siRead(0), 'Amount', 'Value'),
  ColorAmbientIntensityChange: changeWait(siRead(1), 'Amount', 'Value'),
  ColorChange: changeWait(siRead(2), null, 'Color'),
  IRProximityChange: changeWait(siRead(0), 'Amount', 'Proximity'),
  DeltaWaitDistanceCM: changeWait(siRead(0), 'Change', 'Distance'),
  DeltaWaitDistanceInches: changeWait(siRead(1), 'Change', 'DistanceInches'),
  TimerChange: changeWait(readTimer, 'Amount', 'Timer Value', 0),
  ButtonChange: changeWait((u) => buttonValue(u), null, 'Value'),
  TouchChange: {
    emit() {},
    wait(u, n) {
      const c = u.c;
      const start = u.tmp('F');
      c.op('MOVEF_F', touchState(u, n), start);
      waitFor(u, () => {
        const v = touchState(u, n);
        const r = u.tmp('B');
        c.op('CP_NEQF', v, start, r);
        const o = u.outIf(n, 'State', 'B');
        if (o) c.op('CP_NEQF', v, 0, o);
        return r;
      });
      const res = u.outIf(n, 'Result', 'B');
      if (res) c.op('MOVE8_8', 1, res);
    },
  },

  // ── 2순위: 블루투스 메시지
  SendMessage: sendBlock('S'),
  SendMessageNumeric: sendBlock('F'),
  SendMessageBoolean: sendBlock('B'),
  ReceiveMessage: receiveBlock('S'),
  ReceiveMessageNumeric: receiveBlock('F'),
  ReceiveMessageBoolean: receiveBlock('B'),
  MessageCompareText: messageCompare('S'),
  MessageCompareNumeric: messageCompare('F'),
  MessageCompareBoolean: messageCompare('B'),
  MessageUpdateText: messageUpdate('S'),
  MessageUpdateNumeric: messageUpdate('F'),
  MessageUpdateBoolean: messageUpdate('B'),
  MessageChangeValueText: messageChange('S'),
  MessageChangeValueNumeric: messageChange('F'),
  MessageChangeValueBoolean: messageChange('B'),

  // ── 2순위: 블루투스 연결
  BluetoothMessagingOn: { emit: (u) => u.c.op('COM_SET.SET_ON_OFF', HW_BT, 1) },
  BluetoothMessagingOff: { emit: (u) => u.c.op('COM_SET.SET_ON_OFF', HW_BT, 0) },
  BluetoothMessagingInitiate: { emit: (u, n) => u.c.op('COM_SET.SET_CONNECTION', HW_BT, u.inS(n, 'Connect To'), 1) },
  BluetoothMessagingClose: { emit: (u, n) => u.c.op('COM_SET.SET_CONNECTION', HW_BT, u.inS(n, 'Connect To'), 0) },

  // ── 2순위: 파일
  FileWriteText: {
    emit(u, n) {
      const h = fileEnsure(u, n, 2);
      u.c.op('FILE.WRITE_TEXT', h, FILE_DEL, u.inS(n, 'TextIn'));
    },
  },
  FileReadText: {
    emit(u, n) {
      const h = fileEnsure(u, n, 1);
      const o = u.out(n, 'Text', 'S');
      u.c.op('FILE.READ_TEXT', h, FILE_DEL, STR_LEN - 1, o);
    },
  },
  FileReadNumeric: {
    emit(u, n) {
      const h = fileEnsure(u, n, 1);
      const o = u.out(n, 'Numeric', 'F');
      u.c.op('FILE.READ_VALUE', h, FILE_DEL, o);
    },
  },
  FileClose: { emit: (u, n) => fileClose(u, n) },
  FileDelete: {
    emit(u, n) {
      const f = fileClose(u, n);
      u.c.op('FILE.REMOVE', f.name);
    },
  },
};

function range(outside: boolean): Emitter {
  return {
    emit(u, n) {
      const x = u.inF(n, 'Test Value');
      const a = u.tmp('B');
      const b = u.tmp('B');
      const r = u.out(n, 'Result', 'B');
      u.c.op('CP_GTEQF', x, u.inF(n, 'Lower Bound'), a);
      u.c.op('CP_LTEQF', x, u.inF(n, 'Upper Bound'), b);
      u.c.op('AND8', a, b, r);
      if (outside) u.c.op('CP_EQ8', r, 0, r);
    },
  };
}

function arrAppend(bool: boolean): Emitter {
  return {
    emit(u, n) {
      const src = arrIn(u, n, bool);
      const out = arrOut(u, n, bool);
      const sz = u.tmp('W');
      const s1 = u.tmp('W');
      u.c.op('ARRAY.COPY', src, out);
      u.c.op('ARRAY.SIZE', out, sz);
      u.c.op('ADD32', sz, 1, s1);
      u.c.op('ARRAY.RESIZE', out, s1);
      const v = u.in(n, 'valueIn', bool ? 'B' : 'F');
      u.c.op('ARRAY_WRITE', out, sz, bool ? v : cf(v));
    },
  };
}
function arrRead(bool: boolean): Emitter {
  return {
    emit(u, n) {
      const out = u.out(n, 'valueOut', bool ? 'B' : 'F');
      u.c.op('ARRAY_READ', arrIn(u, n, bool), idx(u, n), out);
    },
  };
}
function arrWrite(bool: boolean): Emitter {
  return {
    emit(u, n) {
      const src = arrIn(u, n, bool);
      const out = arrOut(u, n, bool);
      u.c.op('ARRAY.COPY', src, out);
      const v = u.in(n, 'valueIn', bool ? 'B' : 'F');
      u.c.op('ARRAY_WRITE', out, idx(u, n), bool ? v : cf(v));
    },
  };
}
function arrSize(bool: boolean): Emitter {
  return {
    emit(u, n) {
      const w = u.tmp('W');
      const r = u.out(n, 'Size', 'F');
      u.c.op('ARRAY.SIZE', arrIn(u, n, bool), w);
      u.c.op('MOVE32_F', w, r);
    },
  };
}

void isVar;
