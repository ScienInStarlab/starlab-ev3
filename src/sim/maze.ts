// 메이즈 베이직 경기장 — 25 cm 칸 6 × 4(150 × 100 cm), 높이 15 cm 벽, 길 폭 24 cm.
// 경기마다 미로를 새로 만듦(미리 짠 길로는 못 감). 검정 칸(화면에 D) · 빨강 칸(화면에 F + 빨간 불) 미션,
// 오른쪽 바깥 벽의 출구 바닥에 파란 선 — 로봇이 선을 다 넘어 멈추면 탈출.
// 그림은 모두 직접 그림(대회 자료의 그림을 쓰지 않음).
import type { Box } from './drive';

export const CELL = 25;
export const COLS = 6;
export const ROWS = 4;
/** 미로 바깥(출구 쪽) 빈 바닥 */
export const APRON = 25;
export const MAZE_W = COLS * CELL + APRON;
export const MAZE_D = ROWS * CELL;
export const WALL_T = 1;
export const WALL_H = 15;
/** 파란 출구 선 — 바깥 벽 자리부터 이 폭 */
export const EXIT_X = COLS * CELL;
export const EXIT_W = 2;
export const MAZE_MS = 180_000;

export interface Maze {
  /** e[r][c] — (c, r) 칸의 오른쪽 벽 · s[r][c] — 아래쪽 벽 (바깥 위 · 왼쪽 벽은 늘 있음) */
  e: boolean[][];
  s: boolean[][];
  /** 출구 — 오른쪽 바깥 벽이 열린 줄 */
  exitRow: number;
  start: { c: number; r: number; h: number };
  black: [number, number];
  red: [number, number];
}

const rnd = (n: number) => Math.floor(Math.random() * n);

/** 새 미로 — 칸 사이 길이 하나뿐인 미로(깊이 우선), 출발은 왼쪽 아래 칸 */
export function makeMaze(): Maze {
  const e = Array.from({ length: ROWS }, () => Array(COLS).fill(true) as boolean[]);
  const s = Array.from({ length: ROWS }, () => Array(COLS).fill(true) as boolean[]);
  const seen = Array.from({ length: ROWS }, () => Array(COLS).fill(false) as boolean[]);
  const start = { c: 0, r: ROWS - 1 };
  const stack: [number, number][] = [[start.c, start.r]];
  seen[start.r][start.c] = true;
  while (stack.length) {
    const [c, r] = stack[stack.length - 1];
    const next = ([[1, 0], [-1, 0], [0, 1], [0, -1]] as const).map(([dc, dr]) => [c + dc, r + dr] as [number, number])
      .filter(([x, y]) => x >= 0 && y >= 0 && x < COLS && y < ROWS && !seen[y][x]);
    if (!next.length) {
      stack.pop();
      continue;
    }
    const [x, y] = next[rnd(next.length)];
    if (x > c) e[r][c] = false;
    else if (x < c) e[r][x] = false;
    else if (y > r) s[r][c] = false;
    else s[y][c] = false;
    seen[y][x] = true;
    stack.push([x, y]);
  }
  // 출구는 출발에서 먼 오른쪽 바깥 벽(위쪽 두 줄 중 하나)
  const exitRow = rnd(2);
  e[exitRow][COLS - 1] = false;
  // 출발 방향 — 열린 쪽(오른쪽 먼저)
  const h = !e[start.r][start.c] ? 0 : -Math.PI / 2;
  // 미션 칸 — 출발 · 출구 칸 말고, 서로 다른 칸
  const free: [number, number][] = [];
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    if ((c === start.c && r === start.r) || (c === COLS - 1 && r === exitRow)) continue;
    free.push([c, r]);
  }
  const bi = rnd(free.length);
  const black = free.splice(bi, 1)[0];
  const red = free[rnd(free.length)];
  return { e, s, exitRow, start: { ...start, h }, black, red };
}

/** 벽 상자들 — 칸 선 가운데에 두께 WALL_T */
export function mazeWalls(m: Maze): Box[] {
  const t = WALL_T / 2;
  const out: Box[] = [];
  const hz = (c: number, r: number) => out.push({ x0: c * CELL - t, z0: r * CELL - t, x1: (c + 1) * CELL + t, z1: r * CELL + t });
  const vt = (c: number, r: number) => out.push({ x0: c * CELL - t, z0: r * CELL - t, x1: c * CELL + t, z1: (r + 1) * CELL + t });
  for (let c = 0; c < COLS; c++) hz(c, 0);
  for (let r = 0; r < ROWS; r++) vt(0, r);
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    if (m.e[r][c]) vt(c + 1, r);
    if (m.s[r][c]) hz(c, r + 1);
  }
  return out;
}

export const cellAt = (x: number, z: number): [number, number] | null => {
  const c = Math.floor(x / CELL), r = Math.floor(z / CELL);
  return c >= 0 && r >= 0 && c < COLS && r < ROWS ? [c, r] : null;
};
export const cellCenter = (c: number, r: number): [number, number] => [c * CELL + CELL / 2, r * CELL + CELL / 2];

/** 출발 자리 — 출발 칸 가운데 */
export function mazeStart(m: Maze): { x: number; z: number; h: number } {
  const [x, z] = cellCenter(m.start.c, m.start.r);
  return { x, z, h: m.start.h };
}

const BLACK = '#111111';
const RED = '#dc2626';
const BLUE = '#2563eb';

/** 바닥 그림 (1 cm = 1 단위, 부르는 쪽에서 크기를 맞춤) */
export function drawMaze(g: CanvasRenderingContext2D, m: Maze, label: (ko: string, en: string) => string): void {
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, MAZE_W, MAZE_D);
  // 바깥 빈 바닥
  g.fillStyle = '#f1f5f9';
  g.fillRect(EXIT_X, 0, APRON, MAZE_D);
  // 칸 선(옅게)
  g.strokeStyle = '#e5e7eb';
  g.lineWidth = 0.2;
  for (let c = 1; c < COLS; c++) {
    g.beginPath();
    g.moveTo(c * CELL, 0);
    g.lineTo(c * CELL, MAZE_D);
    g.stroke();
  }
  for (let r = 1; r < ROWS; r++) {
    g.beginPath();
    g.moveTo(0, r * CELL);
    g.lineTo(EXIT_X, r * CELL);
    g.stroke();
  }
  // 미션 칸 — 벽 안쪽 칸 바닥 전체
  const pad = WALL_T / 2;
  g.fillStyle = BLACK;
  g.fillRect(m.black[0] * CELL + pad, m.black[1] * CELL + pad, CELL - WALL_T, CELL - WALL_T);
  g.fillStyle = RED;
  g.fillRect(m.red[0] * CELL + pad, m.red[1] * CELL + pad, CELL - WALL_T, CELL - WALL_T);
  // 출발 칸
  const [sx, sz] = [m.start.c * CELL, m.start.r * CELL];
  g.strokeStyle = '#94a3b8';
  g.lineWidth = 0.4;
  g.setLineDash([1.5, 1]);
  g.strokeRect(sx + 2, sz + 2, CELL - 4, CELL - 4);
  g.setLineDash([]);
  g.fillStyle = '#94a3b8';
  g.font = 'bold 3px sans-serif';
  g.textAlign = 'center';
  g.fillText(label('출발', 'START'), sx + CELL / 2, sz + 5.5);
  // 파란 출구 선
  g.fillStyle = BLUE;
  g.fillRect(EXIT_X, m.exitRow * CELL, EXIT_W, CELL);
  g.fillStyle = '#64748b';
  g.font = 'bold 3.5px sans-serif';
  g.fillText(label('출구', 'EXIT'), EXIT_X + APRON / 2 + 1, m.exitRow * CELL + CELL / 2 + 1.2);
}

/** 요철 자리 — 칸 가운데에 길을 가로지르는 1 × 1 cm 막대(길이 16 cm), 미션 · 출발 칸 빼고 */
export function mazeRough(m: Maze, n: number, mixed: boolean): { x0: number; z0: number; x1: number; z1: number }[] {
  const out: { x0: number; z0: number; x1: number; z1: number }[] = [];
  const cells: [number, number][] = [];
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const skip = (c === m.start.c && r === m.start.r) || (c === m.black[0] && r === m.black[1]) || (c === m.red[0] && r === m.red[1]);
    if (!skip) cells.push([c, r]);
  }
  for (let i = 0; i < n && cells.length; i++) {
    const [c, r] = cells.splice(rnd(cells.length), 1)[0];
    // 길 방향 — 이 칸에서 열린 쪽(좌우로 열렸으면 세로 막대)
    const openEW = (c > 0 && !m.e[r][c - 1]) || !m.e[r][c];
    const base = openEW ? Math.PI / 2 : 0;
    const tilt = mixed && Math.random() < 0.5 ? (Math.random() < 0.5 ? 1 : -1) * (Math.PI / 4) : 0;
    const a = base + tilt;
    const [x, z] = cellCenter(c, r);
    const off = (Math.random() - 0.5) * 8;
    const ox = openEW ? off : 0, oz = openEW ? 0 : off;
    const hl = tilt ? 7 : 8;
    out.push({ x0: x + ox - Math.cos(a) * hl, z0: z + oz - Math.sin(a) * hl, x1: x + ox + Math.cos(a) * hl, z1: z + oz + Math.sin(a) * hl });
  }
  return out;
}

/** 탈출 시간 보너스 */
export function timeBonus(ms: number): number {
  const s = ms / 1000;
  return s <= 30 ? 30 : s <= 60 ? 24 : s <= 90 ? 18 : s <= 120 ? 12 : s <= 150 ? 6 : 0;
}

/** 경기 — 시간 · 미션 · 탈출 */
export class MazeMatch {
  time = 0;
  black = false;
  red = false;
  escaped = false;
  escapeMs = 0;
  over = false;
  /** 출구 선을 다 넘은 뒤 멈춰 있던 시간 */
  private still = 0;
  private last: { x: number; z: number } | null = null;
  constructor(public m: Maze) {}

  /** 한 걸음 — 로봇 자리 · 몸 반지름 · 브릭 화면 글 · 불빛 색 */
  update(dt: number, x: number, z: number, radius: number, screen: string, led: string): void {
    if (this.over || this.escaped) return;
    this.time += dt;
    if (this.time >= MAZE_MS) {
      this.time = MAZE_MS;
      this.over = true;
      return;
    }
    const at = cellAt(x, z);
    const txt = screen.toUpperCase();
    if (at && at[0] === this.m.black[0] && at[1] === this.m.black[1] && /\bD\b/.test(txt)) this.black = true;
    if (at && at[0] === this.m.red[0] && at[1] === this.m.red[1] && /\bF\b/.test(txt) && led === 'red') this.red = true;
    // 탈출 — 몸 전체가 파란 선을 넘고(출구 줄) 멈춤
    const past = x - radius > EXIT_X + EXIT_W && z > this.m.exitRow * CELL - 5 && z < (this.m.exitRow + 1) * CELL + 5;
    const moved = this.last ? Math.hypot(x - this.last.x, z - this.last.z) : 1;
    this.last = { x, z };
    if (past && moved < 0.02) {
      this.still += dt;
      if (this.still >= 500) this.finish();
    } else this.still = 0;
  }
  /** 프로그램이 끝났을 때 — 선을 다 넘은 채면 탈출 */
  end(x: number, radius: number): void {
    if (!this.over && !this.escaped && x - radius > EXIT_X + EXIT_W) this.finish();
  }
  private finish() {
    this.escaped = true;
    this.escapeMs = this.time;
  }
  get bonus(): number {
    return this.escaped ? timeBonus(this.escapeMs) : 0;
  }
  get all(): boolean {
    return this.escaped && this.black && this.red;
  }
  get total(): number {
    return (this.escaped ? 70 : 0) + (this.black ? 10 : 0) + (this.red ? 10 : 0) + (this.all ? 50 : 0) + this.bonus;
  }
}
