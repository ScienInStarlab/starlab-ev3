// 로보컵 주니어 레스큐 라인(2027 규정) 연습 경기장 — 1단계: 30 cm 타일 코스, 초록 표시 교차로 · 막다른 길,
// 끊긴 선, 체크포인트, 도착 타일의 빨간 띠, 진행 실패(LoP) · 점수. 경기마다 코스를 새로 만듦.
// 그림은 모두 여기서 새로 그림(규정서의 그림 · 로고를 쓰지 않음). 단위 cm, x 오른쪽 · z 아래쪽(drive.ts 와 같음).
import type { Pose } from './drive';

export const LT = 30;
export const LCOLS = 6;
export const LROWS = 4;
export const LW = LCOLS * LT;
export const LD = LROWS * LT;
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

export type LSide = 'N' | 'E' | 'S' | 'W';
export type LKind = 'start' | 'goal' | 'straight' | 'gap' | 'curve' | 'corner' | 'cross' | 'dead';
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
}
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

/** 새 코스 — 출발은 왼쪽 아래 칸. 교차로 2 ~ 3곳, 막다른 길 하나(자리가 있으면), 끊긴 선 1 ~ 2곳 */
export function makeLineCourse(): LCourse {
  for (;;) {
    const path = walk(13 + rnd(5));
    if (!path) continue;
    const c = build(path);
    if (c) return c;
  }
}

function build(path: number[]): LCourse | null {
  const n = path.length;
  const tiles: (LTile | null)[] = Array(LCOLS * LROWS).fill(null);
  const inS = (k: number): LSide => sideTo(path[k], path[k - 1]);
  const outS = (k: number): LSide => sideTo(path[k], path[k + 1]);
  const onPath = new Set(path);
  tiles[path[0]] = { k: 'start', ends: [outS(0)], cp: true };
  tiles[path[n - 1]] = { k: 'goal', ends: [inS(n - 1)] };
  // 막다른 길 — 길이 꺾이는 타일에서 곧장 앞의 빈 칸으로 들어갔다 돌아 나옴(출발 · 도착 바로 옆은 빼고).
  // 들어갈 때는 표시 없이 곧장, 돌아 나올 때는 그 가지의 초록 하나로 꺾음 — 초록은 교차로 바로 앞 구석에 놓여
  // 그 구석에 닿은 두 가지 모두에서 보이므로, 두 번 지나는 동안 뜻이 엇갈리지 않게 이 모양만 씀
  const deadAt: number[] = [];
  for (let k = 2; k < n - 2; k++) {
    const s = OPP[inS(k)];
    const d = nb(path[k], s);
    if (d >= 0 && !onPath.has(d) && s !== outS(k)) deadAt.push(k * 4 + SIDES.indexOf(s));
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
  const free = shuffle(Array.from({ length: n - 2 }, (_, j) => j + 1).filter((k) => k !== dk));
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
  // 차례 — 막다른 길이면 교차로 → 막다른 길 → 같은 교차로
  const seq: number[] = [];
  path.forEach((p, k) => {
    seq.push(p);
    if (k === dk) seq.push(nb(p, dSide), p);
  });
  const pts = seq.map((p, k) => {
    if (k === seq.length - 1) return 0;
    const t = tiles[p]!;
    return t.k === 'gap' || t.k === 'cross' || t.k === 'dead' ? 10 : 0;
  });
  const entry = seq.map((p, k) => (k ? sideTo(p, seq[k - 1]) : null));
  // 체크포인트 — 방해 요소가 없는 타일, 4 ~ 6 차례마다
  const cps = [0];
  const seen = new Map<number, number>();
  seq.forEach((p) => seen.set(p, (seen.get(p) ?? 0) + 1));
  for (let k = 1; k < seq.length - 2; k++) {
    const t = tiles[seq[k]]!;
    if (k - cps[cps.length - 1] < 4 || seen.get(seq[k])! > 1 || pts[k] || ['cross', 'dead', 'gap'].includes(t.k)) continue;
    if (k - cps[cps.length - 1] >= 4 + rnd(3) || k - cps[cps.length - 1] >= 6) {
      cps.push(k);
      t.cp = true;
    }
  }
  return { tiles, seq, pts, cps, entry };
}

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

export type LFail = 'wrong' | 'out';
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
  private wrongT = 0;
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
  get total(): number {
    return this.hazardPts + this.tilePts + this.exitBonus;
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
  /** judge: 심판이 진행 실패를 부름(끄면 점수만 셈) */
  update(dt: number, x: number, z: number, judge = true): LFail | null {
    if (this.finished || this.fail || this.over) return null;
    this.time += dt;
    const moved = this.last ? Math.hypot(x - this.last.x, z - this.last.z) : 0;
    this.last = { x, z };
    const cell = cellAt(x, z);
    if (cell < 0) {
      if (judge) this.fail = 'out';
      return this.fail;
    }
    if (this.cur < this.goal && cell === this.c.seq[this.cur + 1]) {
      if (this.c.pts[this.cur]) this.hz.add(this.cur);
      this.cur++;
      this.wrongT = 0;
      this.still = 0;
      if (this.c.cps.includes(this.cur)) this.reach(this.cur);
    } else if (cell === this.c.seq[this.cur]) this.wrongT = 0;
    else {
      // 차례에 없는 타일 — 잠깐 걸친 것은 봐줌(로봇 가운데가 0.4초 넘게 있으면)
      this.wrongT += dt;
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
  /** 프로그램이 끝남 — 도착 타일 위에 멈췄으면 끝 */
  end(x: number, z: number): void {
    if (!this.finished && !this.fail && this.cur === this.goal && cellAt(x, z) === this.c.seq[this.goal]) this.finish();
  }
  /** 진행 실패(심판이 불렀거나, 다시 실행) — 다시 놓을 차례를 돌려줌. 세 번 실패하면 다음 체크포인트로 */
  lackOfProgress(): number {
    this.lop++;
    this.attempt++;
    this.fail = null;
    this.wrongT = 0;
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
