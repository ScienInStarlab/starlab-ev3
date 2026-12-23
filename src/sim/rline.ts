// 로보컵 주니어 레스큐 라인(2027 규정) 연습 경기장 — 1단계: 30 cm 타일 코스, 초록 표시 교차로 · 막다른 길,
// 끊긴 선, 체크포인트, 도착 타일의 빨간 띠, 진행 실패(LoP) · 점수. 2단계: 과속방지턱 · 잔해 · 장애물 · 경사로(올라간
// 타일) · 시소. 경기마다 코스를 새로 만듦.
// 그림은 모두 여기서 새로 그림(규정서의 그림 · 로고를 쓰지 않음). 단위 cm, x 오른쪽 · z 아래쪽(drive.ts 와 같음).
import type { Pose } from './drive';

export const LT = 30;
/** 경기장 칸 수 — 코스마다(1 · 2단계 6 × 4, 3단계는 구조 구역이 들어가게 8 × 5). setGrid 로 바꿈 */
export let LCOLS = 6;
export let LROWS = 4;
export let LW = LCOLS * LT;
export let LD = LROWS * LT;
/** 이 코스의 칸 수로 맞춤(코스를 만들거나 바꿀 때) */
export function setGrid(c: { cols?: number; rows?: number }): void {
  LCOLS = c.cols ?? 6;
  LROWS = c.rows ?? 4;
  LW = LCOLS * LT;
  LD = LROWS * LT;
}
/** 구조 구역 — 120 × 90 cm(4 × 3 타일), 벽 높이 10 cm */
export const ZONE_COLS = 4;
export const ZONE_ROWS = 3;
export const ZONE_WALL = 10;
/** 조난자 공 반지름(지름 4.5 cm) */
export const BALL_R = 2.25;
/** 대피 지점 직각삼각형 변 30 cm, 벽 6 cm */
export const TRI = 30;
export const TRI_H = 6;
/** 입구 은색 띠 · 출구 검은 띠 2.5 × 25 cm */
export const STRIP = 2.5;
export const SILVER = '#c9ced6';
/** 검은 선 폭 — 규정 1 ~ 2 cm */
export const LLINE = 1.9;
/** 초록 표시 2.5 × 2.5 cm */
export const MARK = 2.5;
/** 경기 8분 */
export const LMATCH_MS = 480_000;
/** 도착 타일에서 5초 멈추면 끝 */
export const STILL_MS = 5000;
export const GREEN = '#22c55e';
export const RED = '#dc2626';
/** 교차로의 막힌 가지 길이(가운데부터) — 타일 가장자리에서 10 cm 떨어져 끝남 */
const STUB = 5;
/** 경사로 한 타일이 올리는 높이(cm) — 30 cm 에 10 cm ≈ 18°(규정 25° 까지) */
export const RISE = 10;
/** 시소가 기우는 각(도) — 규정 20° 미만 */
export const SEE_TILT = 14;
/** 장애물 크기(cm) — 바닥 10 × 10, 높이 15(규정 15 cm 이상) */
export const BLOCK = 10;
export const BLOCK_H = 15;

export type LSide = 'N' | 'E' | 'S' | 'W';
export type LKind = 'start' | 'goal' | 'straight' | 'gap' | 'curve' | 'corner' | 'cross' | 'dead' | 'bump' | 'ramp' | 'seesaw' | 'block' | 'zone';
export interface LTile {
  k: LKind;
  /** 선이 타일 가장자리까지 가는 쪽 */
  ends: LSide[];
  /** 교차로의 막힌 짧은 가지 */
  stubs?: LSide[];
  /** 초록 표시 — [가지, 쪽]: 가지 arm 위, 쪽 to 방향 칸(교차로 바로 앞) */
  greens?: [LSide, LSide][];
  /** 체크포인트 */
  cp?: boolean;
  /** 높이(cm, 타일 가운데) — 없으면 0 */
  el?: number;
  /** 구역 앞뒤 타일(방해 요소를 놓지 않음) */
  zd?: boolean;
  /** 경사로 — 들어오는 쪽(ends[0])에서 나가는 쪽(ends[1])까지 높이가 바뀌는 만큼(+ 오르막) */
  rise?: number;
}
/** 바닥의 가는 것(과속방지턱 막대 · 잔해) — 가운데 선 */
export interface LSeg { x0: number; z0: number; x1: number; z1: number }
export interface LCourse {
  /** 칸마다 타일(row * LCOLS + col), 빈 칸은 null */
  tiles: (LTile | null)[];
  /** 지나갈 차례(칸 번호) — 막다른 길이 있으면 그 앞 교차로가 두 번 나옴 */
  seq: number[];
  /** 차례마다 방해 요소 점수 — 다음 차례 타일에 닿으면 받음 */
  pts: number[];
  /** 체크포인트인 차례(0 = 출발) */
  cps: number[];
  /** 차례마다 들어오는 쪽(출발은 null) */
  entry: (LSide | null)[];
  /** 1 · 2단계 */
  stage: number;
  /** 과속방지턱 막대(높이 1 cm, 흰색 — 선 위는 검정) */
  bars: LSeg[];
  /** 잔해(이쑤시개 같은 3 mm 막대, 고정 안 됨) */
  debris: LSeg[];
  /** 장애물 바닥 */
  blocks: { x0: number; z0: number; x1: number; z1: number }[];
  /** 칸 수(없으면 6 × 4) */
  cols?: number;
  rows?: number;
  /** 3단계 — 구조 구역 */
  zone?: LZone;
}
/** 구조 구역 — 칸 (c0, r0) 부터 ZONE_COLS × ZONE_ROWS. 입구 · 출구는 구역 밖 타일(차례에서 kz, kz + 1)과 그 쪽 */
export interface LZone {
  c0: number;
  r0: number;
  /** 차례에서 입구 앞 타일(이 다음 차례가 출구 뒤 타일) */
  kz: number;
  ent: { cell: number; side: LSide };
  ext: { cell: number; side: LSide };
  /** 대피 지점 — 꼭짓점(직각 자리) 좌표와 안쪽 방향 */
  green: LTri;
  red: LTri;
  /** 조난자 처음 자리 — live 둘, dead 하나 */
  victims: { x: number; z: number; dead: boolean }[];
}
export interface LTri { x: number; z: number; dx: number; dz: number }
export const zoneRect = (z: LZone) => ({ x0: z.c0 * LT, z0: z.r0 * LT, x1: (z.c0 + ZONE_COLS) * LT, z1: (z.r0 + ZONE_ROWS) * LT });
export const inZone = (z: LZone | undefined, x: number, y: number): boolean => {
  if (!z) return false;
  const r = zoneRect(z);
  return x > r.x0 && x < r.x1 && y > r.z0 && y < r.z1;
};
/** 점이 대피 지점 삼각형 안에 있는지(margin 만큼 안쪽) */
export const inTri = (t: LTri, x: number, z: number, margin = 0): boolean => {
  const u = (x - t.x) * t.dx, v = (z - t.z) * t.dz;
  return u > margin && v > margin && u + v < TRI - margin * 1.42;
};
/** 문 — 구역 가장자리의 30 cm 구간(가운데 · 방향) */
export function doorOf(d: { cell: number; side: LSide }): { x: number; z: number; side: LSide } {
  const [cx, cz] = centerOf(d.cell);
  return { x: cx + V[d.side][0] * (LT / 2), z: cz + V[d.side][1] * (LT / 2), side: d.side };
}
/** 문 앞 띠(구역 안쪽 가장자리를 따라, 25 cm) */
export function stripOf(d: { cell: number; side: LSide }): { x0: number; z0: number; x1: number; z1: number } {
  const o = doorOf(d);
  const [dx, dz] = V[d.side];
  const ix = o.x + dx * (STRIP / 2), iz = o.z + dz * (STRIP / 2);
  const along = dx === 0 ? [12.5, STRIP / 2] : [STRIP / 2, 12.5];
  return { x0: ix - along[0], z0: iz - along[1], x1: ix + along[0], z1: iz + along[1] };
}

export const V: Record<LSide, [number, number]> = { E: [1, 0], W: [-1, 0], N: [0, -1], S: [0, 1] };
export const OPP: Record<LSide, LSide> = { E: 'W', W: 'E', N: 'S', S: 'N' };
const SIDES: LSide[] = ['N', 'E', 'S', 'W'];
const HEAD: Record<LSide, number> = { E: 0, S: Math.PI / 2, W: Math.PI, N: -Math.PI / 2 };

const rnd = (n: number) => Math.floor(Math.random() * n);
const shuffle = <T>(a: T[]): T[] => {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) {
    const j = rnd(i + 1);
    [b[i], b[j]] = [b[j], b[i]];
  }
  return b;
};
const colOf = (i: number) => i % LCOLS;
const rowOf = (i: number) => Math.floor(i / LCOLS);
/** 칸 i 에서 s 쪽 이웃(없으면 -1) */
export function nb(i: number, s: LSide): number {
  const c = colOf(i) + V[s][0], r = rowOf(i) + V[s][1];
  return c < 0 || r < 0 || c >= LCOLS || r >= LROWS ? -1 : r * LCOLS + c;
}
/** a 에서 본 b 의 쪽 */
export function sideTo(a: number, b: number): LSide {
  return SIDES.find((s) => nb(a, s) === b)!;
}
export const cellAt = (x: number, z: number): number => {
  if (x < 0 || z < 0 || x >= LW || z >= LD) return -1;
  return Math.floor(z / LT) * LCOLS + Math.floor(x / LT);
};

/** 출발에서 도착까지 겹치지 않는 길 — 길이 len 칸 */
function walk(len: number): number[] | null {
  const start = (LROWS - 1) * LCOLS;
  const path = [start];
  const used = new Set(path);
  let tries = 0;
  const go = (): boolean => {
    if (++tries > 4000) return false;
    if (path.length === len) return true;
    const cur = path[path.length - 1];
    for (const s of shuffle(SIDES)) {
      const n = nb(cur, s);
      if (n < 0 || used.has(n)) continue;
      path.push(n);
      used.add(n);
      if (go()) return true;
      path.pop();
      used.delete(n);
    }
    return false;
  };
  return go() ? path : null;
}

/** 3단계 — 구역(Z)을 한 칸처럼 지나는 길: 출발 … 입구 앞 E, Z, 출구 뒤 X … 도착. 돌려주는 길에는 Z 가 없고 zi = E 의 자리 */
function walkZone(len: number, zone: Set<number>): { path: number[]; zi: number } | null {
  const start = (LROWS - 1) * LCOLS;
  if (zone.has(start)) return null;
  const Z = -2;
  const nearZ = (c: number) => SIDES.some((s) => zone.has(nb(c, s)));
  const path = [start];
  const used = new Set(path);
  let tries = 0;
  const go = (): boolean => {
    if (++tries > 6000) return false;
    const zAt = path.indexOf(Z);
    if (path.length === len + 1) return zAt >= 5 && path.length - zAt >= 5;
    const cur = path[path.length - 1];
    let next: number[];
    if (cur === Z) next = shuffle([...Array(LCOLS * LROWS).keys()].filter((c) => !zone.has(c) && !used.has(c) && nearZ(c) && c !== path[path.length - 2] && !SIDES.some((s) => nb(c, s) === path[path.length - 2])));
    else {
      next = shuffle(SIDES).map((s) => nb(cur, s)).filter((c) => c >= 0 && !zone.has(c) && !used.has(c));
      if (zAt < 0 && path.length >= 5 && nearZ(cur)) next.unshift(Z);
    }
    for (const c of next) {
      path.push(c);
      used.add(c);
      if (go()) return true;
      path.pop();
      used.delete(c);
    }
    return false;
  };
  if (!go()) return null;
  const zi = path.indexOf(Z) - 1;
  return { path: path.filter((c) => c !== Z), zi };
}

/** 새 코스 — 출발은 왼쪽 아래 칸. 교차로 2 ~ 3곳, 막다른 길 하나(자리가 있으면), 끊긴 선 1 ~ 2곳.
 *  2단계면 곧은 타일에 과속방지턱 · 장애물 · 시소 · 경사로(오르막 → 올라간 타일 → 내리막)와 잔해 */
export function makeLineCourse(stage = 1): LCourse {
  if (stage >= 3) {
    setGrid({ cols: 8, rows: 5 });
    for (;;) {
      // 구역 자리 — 출발 칸(왼쪽 아래)과 겹치지 않게
      const c0 = rnd(LCOLS - ZONE_COLS + 1), r0 = rnd(LROWS - ZONE_ROWS + 1);
      const zone = new Set<number>();
      for (let r = r0; r < r0 + ZONE_ROWS; r++) for (let c = c0; c < c0 + ZONE_COLS; c++) zone.add(r * LCOLS + c);
      const w = walkZone(14 + rnd(5), zone);
      if (!w) continue;
      const c = build(w.path, stage, { c0, r0, cells: zone, zi: w.zi });
      if (c) return c;
    }
  }
  setGrid({ cols: 6, rows: 4 });
  for (;;) {
    const path = walk(13 + rnd(5));
    if (!path) continue;
    const c = build(path, stage);
    if (c) return c;
  }
}

const centerOf = (i: number): [number, number] => [colOf(i) * LT + LT / 2, rowOf(i) * LT + LT / 2];

function build(path: number[], stage = 1, zz?: { c0: number; r0: number; cells: Set<number>; zi: number }): LCourse | null {
  const n = path.length;
  const tiles: (LTile | null)[] = Array(LCOLS * LROWS).fill(null);
  const zi = zz ? zz.zi : -9;
  // 구역과 맞닿은 쪽(입구 앞 E · 출구 뒤 X)
  const zSide = (c: number): LSide => SIDES.find((s) => zz!.cells.has(nb(c, s)))!;
  const inS = (k: number): LSide => (k === zi + 1 ? zSide(path[k]) : sideTo(path[k], path[k - 1]));
  const outS = (k: number): LSide => (k === zi ? zSide(path[k]) : sideTo(path[k], path[k + 1]));
  const onPath = new Set([...path, ...(zz ? zz.cells : [])]);
  if (zz) for (const c of zz.cells) tiles[c] = { k: 'zone', ends: [] };
  tiles[path[0]] = { k: 'start', ends: [outS(0)], cp: true };
  tiles[path[n - 1]] = { k: 'goal', ends: [inS(n - 1)] };
  // 막다른 길 — 길이 꺾이는 타일에서 곧장 앞의 빈 칸으로 들어갔다 돌아 나옴(출발 · 도착 바로 옆은 빼고).
  // 들어갈 때는 표시 없이 곧장, 돌아 나올 때는 그 가지의 초록 하나로 꺾음 — 초록은 교차로 바로 앞 구석에 놓여
  // 그 구석에 닿은 두 가지 모두에서 보이므로, 두 번 지나는 동안 뜻이 엇갈리지 않게 이 모양만 씀
  const deadAt: number[] = [];
  for (let k = 2; k < n - 2; k++) {
    const s = OPP[inS(k)];
    const d = nb(path[k], s);
    if (d >= 0 && !onPath.has(d) && s !== outS(k) && k !== zi && k !== zi + 1) deadAt.push(k * 4 + SIDES.indexOf(s));
  }
  let dk = -1, dSide: LSide = 'N';
  if (deadAt.length && Math.random() < 0.85) {
    const pick = deadAt[rnd(deadAt.length)];
    dk = Math.floor(pick / 4);
    dSide = SIDES[pick % 4];
  }
  if (dk >= 0) {
    const a = inS(dk), b = outS(dk);
    const D = nb(path[dk], dSide);
    tiles[path[dk]] = { k: 'cross', ends: [a, b, dSide], stubs: [OPP[b]], greens: [[dSide, b]] };
    const e = OPP[dSide];
    const perp = SIDES.filter((s) => s !== e && s !== dSide);
    tiles[D] = { k: 'dead', ends: [e], stubs: perp, greens: perp.map((s): [LSide, LSide] => [e, s]) };
  }
  // 나머지 칸 — 교차로 · 끊긴 선 · 곡선 · 직각
  const free = shuffle(Array.from({ length: n - 2 }, (_, j) => j + 1).filter((k) => k !== dk && k !== zi && k !== zi + 1));
  // 구역 앞뒤 타일은 방해 요소 없이 곧은 선 · 곡선 · 직각
  for (const k of [zi, zi + 1]) {
    if (k < 1 || k > n - 2) continue;
    const a = inS(k), b = outS(k);
    tiles[path[k]] = { k: b === OPP[a] ? 'straight' : Math.random() < 0.5 ? 'curve' : 'corner', ends: [a, b], zd: true };
  }
  let crosses = 2 + rnd(2) - (dk >= 0 ? 1 : 0);
  let gaps = 1 + rnd(2);
  let placedGaps = 0;
  for (const k of free) {
    const a = inS(k), b = outS(k);
    const straight = b === OPP[a];
    const rest = SIDES.filter((s) => s !== a && s !== b);
    if (crosses > 0 && k > 1) {
      crosses--;
      // 네 갈래(가로지르는 선이 양쪽으로) — 로봇이 교차로와 직각 꺾임을 헷갈리지 않게
      const stubs = rest;
      const greens: [LSide, LSide][] = straight ? [] : [[a, b]];
      // 교차로를 지난 뒤의 초록(반대쪽에서 오는 로봇의 표시) — 무시해야 함
      if (straight && Math.random() < 0.35) greens.push([b, stubs[0]]);
      tiles[path[k]] = { k: 'cross', ends: [a, b], stubs, greens };
    } else if (straight && gaps > 0) {
      gaps--;
      placedGaps++;
      tiles[path[k]] = { k: 'gap', ends: [a, b] };
    } else if (straight) tiles[path[k]] = { k: 'straight', ends: [a, b] };
    else tiles[path[k]] = { k: Math.random() < 0.5 ? 'curve' : 'corner', ends: [a, b] };
  }
  // 끊긴 선 하나 · 교차로는 모두 놓여야 함
  if (!placedGaps || crosses > 0) return null;
  const bars: LSeg[] = [], debris: LSeg[] = [], blocks: LCourse['blocks'] = [];
  if (stage >= 2) {
    const straightK = () => shuffle(path.map((_, k) => k).filter((k) => k >= 1 && k <= n - 2 && tiles[path[k]]!.k === 'straight' && !tiles[path[k]]!.zd));
    // 경사로 — 오르막 i, 올라간 타일 i+1 ~ j-1(하나 이상, 오르막 바로 뒤 내리막은 안 됨), 내리막 j
    const ks = straightK();
    const pairs: [number, number][] = [];
    // 구역 앞뒤를 사이에 두지 않게(구역은 바닥)
    for (const i of ks) for (const j of ks) if (j >= i + 2 && j - i <= 6 && !(i <= zi + 1 && j >= zi)) pairs.push([i, j]);
    if (pairs.length && Math.random() < 0.8) {
      const [i, j] = pairs[rnd(pairs.length)];
      const t0 = tiles[path[i]]!, t1 = tiles[path[j]]!;
      t0.k = 'ramp';
      t0.rise = RISE;
      t0.el = RISE / 2;
      t1.k = 'ramp';
      t1.rise = -RISE;
      t1.el = RISE / 2;
      for (let k = i + 1; k < j; k++) {
        tiles[path[k]]!.el = RISE;
        if (k === dk) tiles[nb(path[k], dSide)]!.el = RISE;
      }
    }
    const flat = (i: number) => !tiles[i]?.el && tiles[i]?.k !== 'ramp';
    // 장애물 — 경기장 가장자리 · 경사로 · 올라간 타일에서 25 cm 넘게(안쪽 칸, 둘레 8칸 모두 바닥)
    const okBlock = (i: number) => {
      const c = colOf(i), r = rowOf(i);
      if (c < 1 || r < 1 || c > LCOLS - 2 || r > LROWS - 2 || !flat(i)) return false;
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
        const q = (r + dr) * LCOLS + c + dc;
        if (!flat(q) || tiles[q]?.k === 'zone') return false;
      }
      return true;
    };
    const pick = (ok: (i: number) => boolean) => straightK().find((k) => ok(path[k]));
    if (Math.random() < 0.85) {
      const k = pick(okBlock);
      if (k !== undefined) {
        tiles[path[k]]!.k = 'block';
        const [cx, cz] = centerOf(path[k]);
        blocks.push({ x0: cx - BLOCK / 2, z0: cz - BLOCK / 2, x1: cx + BLOCK / 2, z1: cz + BLOCK / 2 });
      }
    }
    if (Math.random() < 0.75) {
      const k = pick(flat);
      if (k !== undefined) tiles[path[k]]!.k = 'seesaw';
    }
    if (Math.random() < 0.85) {
      const k = pick(flat);
      if (k !== undefined) {
        const t = tiles[path[k]]!;
        t.k = 'bump';
        const [cx, cz] = centerOf(path[k]);
        const [dx, dz] = V[t.ends[0]];
        // 선과 직각인 막대 둘(선 방향으로 ±6 cm), 길이 26 cm
        for (const u of [-6, 6]) bars.push({ x0: cx + dx * u - dz * 13, z0: cz + dz * u - dx * 13, x1: cx + dx * u + dz * 13, z1: cz + dz * u + dx * 13 });
      }
    }
    // 2단계다운 코스만 — 요소가 둘 넘게 놓여야 함(곧은 타일이 적은 길은 다시 만듦)
    if (tiles.filter((t) => t && ['ramp', 'block', 'seesaw', 'bump'].includes(t.k)).length < (zz ? 2 : 3)) return null;
    // 잔해 — 바닥 타일 몇 곳에 짧은 막대(길이 4 ~ 6 cm, 아무 방향)
    const spots = shuffle(path.slice(1, -1).filter((i) => flat(i) && ['straight', 'curve', 'corner', 'gap'].includes(tiles[i]!.k))).slice(0, 3 + rnd(3));
    for (const i of spots) {
      const [cx, cz] = centerOf(i);
      const x = cx + (Math.random() - 0.5) * 16, z = cz + (Math.random() - 0.5) * 16;
      const a = Math.random() * Math.PI, h = 2 + Math.random();
      debris.push({ x0: x - Math.cos(a) * h, z0: z - Math.sin(a) * h, x1: x + Math.cos(a) * h, z1: z + Math.sin(a) * h });
    }
    // 잔해를 놓을 바닥 타일이 하나도 없으면 다시 만듦
    if (!debris.length) return null;
  }
  // 차례 — 막다른 길이면 교차로 → 막다른 길 → 같은 교차로
  const seq: number[] = [];
  path.forEach((p, k) => {
    seq.push(p);
    if (k === dk) seq.push(nb(p, dSide), p);
  });
  const pts = seq.map((p, k) => {
    if (k === seq.length - 1) return 0;
    const t = tiles[p]!;
    return HAZ[t.k] ?? 0;
  });
  const kz = zz ? seq.indexOf(path[zi]) : -1;
  const entry = seq.map((p, k) => (!k ? null : k === kz + 1 && zz ? zSide(p) : sideTo(p, seq[k - 1])));
  // 체크포인트 — 방해 요소가 없는 타일, 4 ~ 6 차례마다
  const cps = [0];
  const seen = new Map<number, number>();
  seq.forEach((p) => seen.set(p, (seen.get(p) ?? 0) + 1));
  for (let k = 1; k < seq.length - 2; k++) {
    const t = tiles[seq[k]]!;
    // 구역 바로 뒤는 늘 체크포인트(구역이 든 구간을 정함), 구역 바로 앞은 아님
    if (k === kz + 1 && zz) {
      cps.push(k);
      t.cp = true;
      continue;
    }
    if (k === kz) continue;
    if (k - cps[cps.length - 1] < 4 || seen.get(seq[k])! > 1 || pts[k] || HAZ[t.k]) continue;
    if (k - cps[cps.length - 1] >= 4 + rnd(3) || k - cps[cps.length - 1] >= 6) {
      cps.push(k);
      t.cp = true;
    }
  }
  let zone: LZone | undefined;
  if (zz) {
    const ent = { cell: path[zi], side: outS(zi) };
    const ext = { cell: path[zi + 1], side: inS(zi + 1) };
    // 대피 지점 — 문 둘에서 먼 구석 둘(직각이 구석)
    const r = { x0: zz.c0 * LT, z0: zz.r0 * LT, x1: (zz.c0 + ZONE_COLS) * LT, z1: (zz.r0 + ZONE_ROWS) * LT };
    const corners: LTri[] = [
      { x: r.x0, z: r.z0, dx: 1, dz: 1 },
      { x: r.x1, z: r.z0, dx: -1, dz: 1 },
      { x: r.x0, z: r.z1, dx: 1, dz: -1 },
      { x: r.x1, z: r.z1, dx: -1, dz: -1 },
    ];
    const doors = [doorOf(ent), doorOf(ext)];
    const near = (t: LTri) => Math.min(...doors.map((d) => Math.hypot(d.x - t.x, d.z - t.z)));
    // 문 가장자리가 구석에서 TRI 안이면 그 구석은 못 씀
    const ok = corners.filter((t) => near(t) > LT / 2 + TRI - 1);
    if (ok.length < 2) return null;
    const two = shuffle(ok).slice(0, 2);
    // 조난자 — 벽 · 삼각형 · 문에서 떨어진 자리, 서로 15 cm 넘게
    const victims: LZone['victims'] = [];
    for (let tries = 0; victims.length < 3 && tries < 500; tries++) {
      const x = r.x0 + 12 + Math.random() * (r.x1 - r.x0 - 24), z = r.z0 + 12 + Math.random() * (r.z1 - r.z0 - 24);
      if (two.some((t) => inTri(t, x, z, -12))) continue;
      if (doors.some((d) => Math.hypot(d.x - x, d.z - z) < 25)) continue;
      if (victims.some((v) => Math.hypot(v.x - x, v.z - z) < 15)) continue;
      victims.push({ x, z, dead: victims.length === 2 });
    }
    if (victims.length < 3) return null;
    zone = { c0: zz.c0, r0: zz.r0, kz, ent, ext, green: two[0], red: two[1], victims };
  }
  return { tiles, seq, pts, cps, entry, stage, bars, debris, blocks, cols: LCOLS, rows: LROWS, zone };
}

/** 방해 요소 점수 — 타일마다(규정 5.6.1) */
const HAZ: Partial<Record<LKind, number>> = { gap: 10, cross: 10, dead: 10, bump: 10, ramp: 10, block: 20, seesaw: 20 };

/** (x, z) 의 높이(cm) — 올라간 타일 · 경사로, 시소는 see(그 시소의 기운 각, 라디안 — 들어오는 쪽이 올라가면 +) */
export function heightAt(c: LCourse, x: number, z: number, see = 0): number {
  return tileH(c, cellAt(x, z), x, z, see);
}
/** 타일 i 의 면이 (x, z) 에서 가지는 높이(타일 밖 점도 그 면을 늘려서) — 3D 면 꼭짓점에 씀 */
export function tileH(c: LCourse, i: number, x: number, z: number, see = 0): number {
  const t = i < 0 ? null : c.tiles[i];
  if (!t) return 0;
  const [cx, cz] = centerOf(i);
  // 들어오는 쪽 가장자리 0 → 나가는 쪽 1
  const along = () => {
    const [dx, dz] = V[t.ends[0]];
    return 0.5 - ((x - cx) * dx + (z - cz) * dz) / LT;
  };
  if (t.k === 'ramp') return (t.el ?? 0) + (t.rise ?? 0) * (along() - 0.5);
  if (t.k === 'seesaw') return SEE_H + Math.tan(see) * (0.5 - along()) * LT;
  return t.el ?? 0;
}
/** 시소 경첩 높이 — 기울었을 때 낮은 끝이 바닥에 닿음 */
export const SEE_H = (LT / 2) * Math.tan((SEE_TILT * Math.PI) / 180);

/** 차례 k 에서 다시 놓는 자리 — 바퀴 축이 들어오는 가장자리 안쪽 4 cm, 길 쪽을 봄(곡선 타일에서도 센서가 선 가까이) */
export function poseAt(c: LCourse, k: number): Pose {
  const p = c.seq[k];
  const cx = colOf(p) * LT + LT / 2, cz = rowOf(p) * LT + LT / 2;
  if (k === 0) {
    const o = c.tiles[p]!.ends[0];
    return { x: cx - V[o][0] * 6, z: cz - V[o][1] * 6, h: HEAD[o] };
  }
  const e = c.entry[k]!;
  return { x: cx + V[e][0] * 11, z: cz + V[e][1] * 11, h: HEAD[OPP[e]] };
}

export type LFail = 'wrong' | 'out' | 'lost' | 'fall';
/** 코스 밖(선이 없는 칸)에 이만큼 있으면 진행 실패 — 장애물을 돌아가는 동안은 봐줌 */
export const LOST_MS = 8000;
const RATE = [5, 3, 1, 0];

/** 경기 — 차례대로 타일에 닿으면 방해 요소 점수, 체크포인트 · 도착에서 지나온 타일 점수, 진행 실패면 체크포인트부터 */
export class LineMatch {
  /** 지금 차례 */
  cur = 0;
  /** 마지막 체크포인트 차례 */
  lastCp = 0;
  /** 이 구간 몇 번째 시도(1부터) */
  attempt = 1;
  /** 진행 실패 수 */
  lop = 0;
  time = 0;
  /** 점수를 받은 방해 요소(차례) */
  hz = new Set<number>();
  /** 체크포인트 · 도착에서 받은 타일 점수 */
  tilePts = 0;
  /** 도착 타일에 5초 멈춤 — 경기 끝 */
  finished = false;
  fail: LFail | null = null;
  /** 3번 실패해 건너뛴 체크포인트 구간 수 */
  skipped = 0;
  /** 구조 구역 — 이번 시도에 들어감 · 나가서 30점 · 구역이 든 구간의 진행 실패 수 · 구한 조난자 */
  zoneIn = false;
  zoneExit = false;
  zoneLop = 0;
  live = 0;
  dead = false;
  /** 살아 있는 조난자 둘보다 먼저 빨간 곳에 둔 죽은 조난자(배율 없음) */
  deadEarly = false;
  private wrongT = 0;
  private offT = 0;
  private still = 0;
  private last: { x: number; z: number } | null = null;
  constructor(public c: LCourse) {}
  get goal(): number {
    return this.c.seq.length - 1;
  }
  get hazardPts(): number {
    let s = 0;
    for (const k of this.hz) s += this.c.pts[k];
    return s;
  }
  get exitBonus(): number {
    return this.finished ? Math.max(10, 60 - 5 * this.lop) : 0;
  }
  /** 구역을 나가면 30점(규정 5.6.11) */
  get zonePts(): number {
    return this.zoneExit ? 30 : 0;
  }
  /** 구조 배율 — 구할 때마다 × MAX(1.25, 1.4 − 0.05 × 구역 구간 진행 실패) */
  get multiplier(): number {
    const one = Math.max(1.25, 1.4 - 0.05 * this.zoneLop);
    return Math.pow(one, this.live + (this.dead ? 1 : 0));
  }
  get total(): number {
    return Math.round((this.hazardPts + this.tilePts + this.zonePts + this.exitBonus) * this.multiplier * 10) / 10;
  }
  /** 조난자를 대피 지점에 놓음 — red: 빨간 곳. 'ok' 구함 · 'early' 산 사람 둘 전에 죽은 조난자 · 'wrong' 다른 색 */
  evacuate(deadVictim: boolean, red: boolean): 'ok' | 'early' | 'wrong' {
    if (this.finished || this.over) return 'wrong';
    if (!deadVictim && !red) {
      if (this.live >= 2) return 'wrong';
      this.live++;
      return 'ok';
    }
    if (deadVictim && red) {
      if (this.dead) return 'wrong';
      if (this.live >= 2) {
        this.dead = true;
        return 'ok';
      }
      this.deadEarly = true;
      return 'early';
    }
    return 'wrong';
  }
  get over(): boolean {
    return this.time >= LMATCH_MS;
  }
  /** 방해 요소 모두의 점수 */
  get hazardMax(): number {
    return this.c.pts.reduce((a, b) => a + b, 0);
  }
  private reach(k: number): void {
    this.tilePts += (k - this.lastCp) * RATE[Math.min(this.attempt, 4) - 1];
    this.lastCp = k;
    this.attempt = 1;
  }
  /** judge: 심판이 진행 실패를 부름(끄면 점수만 셈) · onLine: 로봇 가운데 가까이 검은 선이 있음
   *  (차례가 아닌 타일은 그 선에 닿아야 진행 실패 — 규정 5.5.1c '차례가 아닌 선에 닿음') */
  update(dt: number, x: number, z: number, judge = true, onLine = true): LFail | null {
    if (this.finished || this.fail || this.over) return null;
    this.time += dt;
    const moved = this.last ? Math.hypot(x - this.last.x, z - this.last.z) : 0;
    this.last = { x, z };
    const cell = cellAt(x, z);
    if (cell < 0) {
      if (judge) this.fail = 'out';
      return this.fail;
    }
    const zn = this.c.zone;
    if (zn && inZone(zn, x, z)) {
      // 구역 안 — 입구 앞 타일까지 왔으면 자유롭게(구역은 한 덩어리로 봄)
      if (this.cur === zn.kz) {
        this.zoneIn = true;
        this.wrongT = 0;
        this.offT = 0;
        return this.fail;
      }
    }
    // 장애물 타일을 크게 돌아 그 타일을 건너뛰고 다음 타일에 닿음 — 돌아간 것으로 봄
    if (this.cur + 2 <= this.goal && cell === this.c.seq[this.cur + 2] && this.c.tiles[this.c.seq[this.cur + 1]]?.k === 'block') {
      if (this.c.pts[this.cur]) this.hz.add(this.cur);
      this.cur++;
      if (this.c.cps.includes(this.cur)) this.reach(this.cur);
    }
    if (this.cur < this.goal && cell === this.c.seq[this.cur + 1]) {
      if (this.c.pts[this.cur]) this.hz.add(this.cur);
      if (zn && this.cur === zn.kz && this.zoneIn) this.zoneExit = true;
      this.cur++;
      this.wrongT = 0;
      this.still = 0;
      if (this.c.cps.includes(this.cur)) this.reach(this.cur);
      this.offT = 0;
    } else if (cell === this.c.seq[this.cur]) {
      this.wrongT = 0;
      this.offT = 0;
    } else if (!this.c.tiles[cell]) {
      // 선이 없는 칸(장애물을 돌아가는 길 등) — 오래 머물면 선을 잃은 것
      this.wrongT = 0;
      this.offT += dt;
      if (this.offT > LOST_MS && judge) this.fail = 'lost';
    } else {
      // 차례에 없는 타일 — 그 선에 닿아 0.4초 넘게 있으면
      this.wrongT = onLine ? this.wrongT + dt : 0;
      if (this.wrongT > 400 && judge) this.fail = 'wrong';
    }
    if (this.cur === this.goal && cell === this.c.seq[this.goal]) {
      this.still = moved < 0.02 ? this.still + dt : 0;
      if (this.still >= STILL_MS) this.finish();
    }
    return this.fail;
  }
  private finish(): void {
    this.reach(this.goal);
    this.finished = true;
  }
  /** 올라간 타일 · 시소 옆으로 떨어짐(또는 경사로가 아닌 곳으로 오르려 함) */
  fall(judge = true): void {
    if (judge && !this.finished && !this.fail && !this.over) this.fail = 'fall';
  }
  /** 프로그램이 끝남 — 도착 타일 위에 멈췄으면 끝 */
  end(x: number, z: number): void {
    if (!this.finished && !this.fail && this.cur === this.goal && cellAt(x, z) === this.c.seq[this.goal]) this.finish();
  }
  /** 진행 실패(심판이 불렀거나, 다시 실행) — 다시 놓을 차례를 돌려줌. 세 번 실패하면 다음 체크포인트로 */
  lackOfProgress(): number {
    this.lop++;
    if (this.c.zone && this.lastCp <= this.c.zone.kz) this.zoneLop++;
    this.zoneIn = false;
    this.attempt++;
    this.fail = null;
    this.wrongT = 0;
    this.offT = 0;
    this.still = 0;
    this.last = null;
    if (this.attempt > 3) {
      const next = this.c.cps.find((k) => k > this.lastCp);
      if (next !== undefined) {
        this.lastCp = next;
        this.attempt = 1;
        this.skipped++;
      }
    }
    this.cur = this.lastCp;
    return this.lastCp;
  }
}

/** 코스 그림 — g 는 cm 단위로 맞춰 둔 붓 */
export function drawLineCourse(g: CanvasRenderingContext2D, c: LCourse, label: (ko: string, en: string) => string): void {
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, LW, LD);
  g.strokeStyle = '#e2e8f0';
  g.lineWidth = 0.3;
  for (let i = 0; i <= LCOLS; i++) {
    g.beginPath();
    g.moveTo(i * LT, 0);
    g.lineTo(i * LT, LD);
    g.stroke();
  }
  for (let j = 0; j <= LROWS; j++) {
    g.beginPath();
    g.moveTo(0, j * LT);
    g.lineTo(LW, j * LT);
    g.stroke();
  }
  c.tiles.forEach((t, i) => {
    if (t) drawLTile(g, t, colOf(i) * LT + LT / 2, rowOf(i) * LT + LT / 2, label);
  });
  // 과속방지턱(흰 막대, 선 위는 검정) — 바닥에는 옅은 테두리만, 잔해(나무 이쑤시개)는 옅은 나무색
  // (컬러 센서 · 카메라가 선으로 보지 않게 밝은 색)
  g.lineCap = 'round';
  for (const b of c.bars) {
    g.strokeStyle = '#cbd5e1';
    g.lineWidth = 1.2;
    g.beginPath();
    g.moveTo(b.x0, b.z0);
    g.lineTo(b.x1, b.z1);
    g.stroke();
    g.strokeStyle = '#ffffff';
    g.lineWidth = 0.8;
    g.stroke();
  }
  // 막대가 덮은 검은 선은 다시 검정
  c.tiles.forEach((t, i) => {
    if (t?.k === 'bump') {
      const [cx, cz] = centerOf(i);
      const [dx, dz] = V[t.ends[0]];
      g.strokeStyle = '#111111';
      g.lineWidth = LLINE;
      g.lineCap = 'butt';
      g.beginPath();
      g.moveTo(cx + dx * 8, cz + dz * 8);
      g.lineTo(cx - dx * 8, cz - dz * 8);
      g.stroke();
    }
  });
  // 구조 구역 — 입구 은색 띠 · 출구 검은 띠 · 대피 지점(빈 가운데, 색 벽)
  const zn = c.zone;
  if (zn) {
    const r = zoneRect(zn);
    g.fillStyle = '#fbfbf9';
    g.fillRect(r.x0, r.z0, r.x1 - r.x0, r.z1 - r.z0);
    const fill = (q: { x0: number; z0: number; x1: number; z1: number }, col: string) => {
      g.fillStyle = col;
      g.fillRect(q.x0, q.z0, q.x1 - q.x0, q.z1 - q.z0);
    };
    fill(stripOf(zn.ent), SILVER);
    fill(stripOf(zn.ext), '#111111');
    for (const [t, col] of [[zn.green, GREEN], [zn.red, RED]] as const) {
      g.strokeStyle = col;
      g.lineWidth = 1.6;
      g.lineJoin = 'miter';
      g.beginPath();
      const k = 0.8;
      g.moveTo(t.x + t.dx * k, t.z + t.dz * k);
      g.lineTo(t.x + t.dx * (TRI - k * 2.4), t.z + t.dz * k);
      g.lineTo(t.x + t.dx * k, t.z + t.dz * (TRI - k * 2.4));
      g.closePath();
      g.stroke();
    }
  }
  g.lineCap = 'round';
  g.strokeStyle = '#dcc39a';
  g.lineWidth = 0.35;
  for (const d of c.debris) {
    g.beginPath();
    g.moveTo(d.x0, d.z0);
    g.lineTo(d.x1, d.z1);
    g.stroke();
  }
  g.lineCap = 'butt';
}

function drawLTile(g: CanvasRenderingContext2D, t: LTile, cx: number, cz: number, label: (ko: string, en: string) => string): void {
  const P = (s: LSide, d: number): [number, number] => [cx + V[s][0] * d, cz + V[s][1] * d];
  const H = LT / 2;
  // 체크포인트 표시(사람에게 보이는 둥근 판) — 선이 없는 구석
  if (t.cp) {
    const used = [...t.ends, ...(t.stubs ?? [])];
    const quads: [LSide, LSide][] = [['N', 'E'], ['E', 'S'], ['S', 'W'], ['W', 'N']];
    const q = quads.map((x) => ({ x, n: x.filter((s) => used.includes(s)).length })).sort((a, b) => a.n - b.n)[0].x;
    const px = cx + (V[q[0]][0] + V[q[1]][0]) * 9, pz = cz + (V[q[0]][1] + V[q[1]][1]) * 9;
    g.fillStyle = '#e2e8f0';
    g.strokeStyle = '#94a3b8';
    g.lineWidth = 0.4;
    g.beginPath();
    g.arc(px, pz, 3.5, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    g.fillStyle = '#64748b';
    g.font = 'bold 2.6px sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('CP', px, pz);
  }
  g.strokeStyle = '#111111';
  g.lineWidth = LLINE;
  g.lineCap = 'square';
  g.lineJoin = 'miter';
  const seg = (a: [number, number], b: [number, number]) => {
    g.beginPath();
    g.moveTo(a[0], a[1]);
    g.lineTo(b[0], b[1]);
    g.stroke();
  };
  const C: [number, number] = [cx, cz];
  const [a, b] = t.ends;
  switch (t.k) {
    case 'start':
      seg(P(OPP[a], 11), P(a, H));
      g.fillStyle = '#94a3b8';
      g.font = 'bold 3px sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      {
        const side = a === 'E' || a === 'W' ? 'N' : 'W';
        const [lx, lz] = P(side, 9);
        g.fillText(label('출발', 'START'), lx, lz);
      }
      break;
    case 'straight':
    case 'bump':
    case 'ramp':
    case 'seesaw':
    case 'block':
      seg(P(a, H), P(b, H));
      break;
    case 'gap':
      // 앞 11 cm 선, 11 cm 끊김, 뒤 8 cm 선(규정: 끊김 앞 5 cm 넘는 곧은 선, 끊김 20 cm 까지)
      seg(P(a, H), P(a, 4));
      seg(P(b, 7), P(b, H));
      break;
    case 'curve': {
      g.lineCap = 'butt';
      const ox = cx + (V[a][0] + V[b][0]) * H, oz = cz + (V[a][1] + V[b][1]) * H;
      const [ax, az] = P(a, H), [bx, bz] = P(b, H);
      const a0 = Math.atan2(az - oz, ax - ox), a1 = Math.atan2(bz - oz, bx - ox);
      let d = a1 - a0;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      g.beginPath();
      g.arc(ox, oz, H, a0, a1, d < 0);
      g.stroke();
      break;
    }
    case 'corner':
      g.beginPath();
      g.moveTo(...P(a, H));
      g.lineTo(...C);
      g.lineTo(...P(b, H));
      g.stroke();
      break;
    case 'goal': {
      seg(P(a, H), C);
      g.fillStyle = RED;
      const across = a === 'E' || a === 'W';
      if (across) g.fillRect(cx - 1.25, cz - H, 2.5, LT);
      else g.fillRect(cx - H, cz - 1.25, LT, 2.5);
      break;
    }
    case 'cross':
    case 'dead':
      for (const s of t.ends) seg(C, P(s, H));
      for (const s of t.stubs ?? []) seg(C, P(s, STUB));
      break;
  }
  g.fillStyle = GREEN;
  // 선 가장자리와 교차로 가장자리에 붙여 놓음(가운데에서 선 폭 절반 + 표시 절반)
  const off = LLINE / 2 + MARK / 2;
  for (const [arm, to] of t.greens ?? []) {
    const mx = cx + (V[arm][0] + V[to][0]) * off, mz = cz + (V[arm][1] + V[to][1]) * off;
    g.fillRect(mx - MARK / 2, mz - MARK / 2, MARK, MARK);
  }
  g.lineCap = 'butt';
}
