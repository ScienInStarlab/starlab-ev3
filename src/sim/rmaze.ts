// 레스큐 메이즈 경기장 (RoboCupJunior Rescue Maze 2027 규칙을 바탕으로 한 연습용) — 30 cm 타일 8 × 5, 벽 높이 12.5 cm.
// 경기마다 미로 · 색 타일 · 피해자를 새로 만듦(미리 짠 길로는 못 감).
//   검정 타일: 들어가면 진행 실패(LoP) · 파랑 타일: 들어간 뒤 5초 멈춰야 함(30점) · 은색 타일: 체크포인트(10점)
//   과속방지턱(5점) · 경사로(오르막 · 올라간 타일 · 내리막, 지나면 10점) · 계단(꼭대기가 있는 한 타일, 10점) · 장애물(16 cm 상자)
//   위험 구역(2 × 2, 벽으로 둘러싸고 입구 안쪽이 빨강 타일) — 안에 잔해(이쑤시개) · 2 cm 과속방지턱 · 장애물(규정 4.2 · 4.4)
//   벽의 피해자: 스마일(슬픔 · 무표정 · 웃음) / 인지 피해자(동심원 5개 색의 합 2 · 1 · 0)
//   피해자 앞 반지름 15 cm 반원 안에서 멈춰 불빛을 0.5초 켜고 0.5초 끄기로 5초 깜빡이면 찾음,
//   구조 키트를 그 반원 안에 떨어뜨리면 더 줌. 출발 타일에서 불을 켠 채 5초 멈추면 탈출 보너스, 경기 끝.
// 그림은 모두 직접 그림(대회 자료의 그림을 쓰지 않음).
import type { Box } from './drive';

export const RT = 30;
export const RCOLS = 8;
export const RROWS = 5;
export const RW = RCOLS * RT;
export const RD = RROWS * RT;
export const RWALL_T = 1;
export const RWALL_H = 12.5;
export const RMATCH_MS = 480_000;
/** 피해자 찾기 반원 반지름 */
export const VIC_R = 15;
/** 피해자 가운데 높이(바닥에서) */
export const VIC_Y = 9.5;

export type RSide = 'N' | 'E' | 'S' | 'W';
export type Tile = 'start' | 'black' | 'blue' | 'silver' | 'red' | '';

export interface Victim {
  c: number;
  r: number;
  side: RSide;
  /** 벽 면 위 자리 · 타일 안쪽을 보는 방향 */
  x: number;
  z: number;
  nx: number;
  nz: number;
  kind: 'smiley' | 'cog';
  /** 0 다치지 않음 · 1 안정 · 2 다침 */
  state: number;
  /** 인지 피해자 — 안쪽부터 고리 5개의 값(검정 −2 · 빨강 −1 · 노랑 0 · 초록 1 · 파랑 2) */
  rings: number[];
  /** 왼쪽 · 오른쪽 벽만 따라가서는 못 가는 타일(점수 3배) */
  floating: boolean;
  /** 그림이 돌아간 각(도) */
  rot: number;
}

export interface RMaze {
  /** e[r][c] — (c, r) 오른쪽 벽 · s[r][c] — 아래쪽 벽(바깥 위 · 왼쪽 벽은 늘 있음) */
  e: boolean[][];
  s: boolean[][];
  tiles: Tile[][];
  start: { c: number; r: number; h: number };
  /** h: 높이(cm) — 위험 구역 안은 2 */
  bumps: { x0: number; z0: number; x1: number; z1: number; c: number; r: number; h?: number }[];
  victims: Victim[];
  /** 위험 구역(2 × 2 타일, 벽으로 둘러쌈) — 입구 안쪽 타일이 빨강 */
  hz?: { c0: number; r0: number; door: { c: number; r: number; side: RSide } } | null;
  /** 평평한 타일 높이(cm) — 경사로 사이의 올라간 타일 */
  el?: number[][];
  /** 경사로 타일 — dir 쪽 가장자리가 h1, 반대쪽이 h0 */
  ramps?: { c: number; r: number; dir: RSide; h0: number; h1: number }[];
  /** 계단 타일(가운데가 꼭대기) — ew 이면 동서로 지나감 */
  stairs?: { c: number; r: number; ew: boolean }[];
  /** 잔해(이쑤시개) */
  debris?: { x0: number; z0: number; x1: number; z1: number }[];
  /** 장애물(높이 16 cm 상자) */
  obst?: { x0: number; z0: number; x1: number; z1: number; c: number; r: number }[];
}

const rnd = (n: number) => Math.floor(Math.random() * n);
const DIRS: Record<RSide, [number, number]> = { N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] };
const ORDER: RSide[] = ['N', 'E', 'S', 'W'];

/** (c, r) 의 그쪽에 벽이 있나 — 검정 타일은 따로(벽이 아님) */
export function wallAt(m: { e: boolean[][]; s: boolean[][] }, c: number, r: number, d: RSide): boolean {
  if (d === 'E') return c >= RCOLS - 1 ? true : m.e[r][c];
  if (d === 'S') return r >= RROWS - 1 ? true : m.s[r][c];
  if (d === 'W') return c <= 0 ? true : m.e[r][c - 1];
  return r <= 0 ? true : m.s[r - 1][c];
}

/** 왼쪽 · 오른쪽 벽 따라가기로 갈 수 있는 타일(검정은 벽으로 봄) — 나머지는 떠 있는 타일 */
function linearTiles(m: RMaze): boolean[][] {
  const seen = Array.from({ length: RROWS }, () => Array(RCOLS).fill(false) as boolean[]);
  const blocked = (c: number, r: number, d: RSide) => {
    if (wallAt(m, c, r, d)) return true;
    const [dc, dr] = DIRS[d];
    return m.tiles[r + dr][c + dc] === 'black';
  };
  for (const hand of [1, -1]) {
    let c = m.start.c, r = m.start.r, d = 0; // 처음엔 북쪽을 봄
    for (let k = 0; k < 4 * RCOLS * RROWS * 4; k++) {
      seen[r][c] = true;
      // 손 쪽이 열렸으면 그쪽, 아니면 앞, 아니면 반대쪽으로 돎
      let moved = false;
      for (const t of [hand, 0, -hand, 2]) {
        const nd = (d + t + 4) % 4;
        if (!blocked(c, r, ORDER[nd])) {
          d = nd;
          const [dc, dr] = DIRS[ORDER[d]];
          c += dc;
          r += dr;
          moved = true;
          break;
        }
      }
      if (!moved) break;
    }
  }
  return seen;
}

/** 위험 구역 크기(타일) */
export const HZ_W = 2;
export const HZ_H = 2;
/** 경사로 높이(cm) — 30 cm 타일에서 약 15° */
export const RAMP_RISE = 8;
/** 계단 — 한 단 2 cm, 앞뒤 디딤 4.5 cm(약 24°), 가운데 꼭대기 21 cm */
export const STEP_H = 2;
export const STEP_L = 4.5;
/** 장애물(높이 15 cm 넘음) */
export const OBST_H = 16;
export const OBST_S = 6;

/** (c, r) 가 위험 구역 안인가 */
export function inHazard(m: { hz?: RMaze['hz'] }, c: number, r: number): boolean {
  const z = m.hz;
  return !!z && c >= z.c0 && c < z.c0 + HZ_W && r >= z.r0 && r < z.r0 + HZ_H;
}

/** 새 경기장 */
export function makeRMaze(): RMaze {
  const e = Array.from({ length: RROWS }, () => Array(RCOLS).fill(true) as boolean[]);
  const s = Array.from({ length: RROWS }, () => Array(RCOLS).fill(true) as boolean[]);
  const seen = Array.from({ length: RROWS }, () => Array(RCOLS).fill(false) as boolean[]);
  const start = { c: 0, r: RROWS - 1 };
  // 위험 구역(2 × 2) — 벽으로 둘러싸고 입구 하나, 출발 타일에서 떨어져(규정 4.2)
  const hz0 = { c0: 2 + rnd(RCOLS - HZ_W - 2), r0: rnd(RROWS - HZ_H + 1) };
  const inZ = (c: number, r: number) => c >= hz0.c0 && c < hz0.c0 + HZ_W && r >= hz0.r0 && r < hz0.r0 + HZ_H;
  // 구역 밖 · 안을 따로 미로로(사이 벽은 그대로) — 구역 밖은 2 × 2 를 빼도 늘 이어짐
  const carve = (sc: number, sr: number) => {
    const zone = inZ(sc, sr);
    const stack: [number, number][] = [[sc, sr]];
    seen[sr][sc] = true;
    while (stack.length) {
      const [c, r] = stack[stack.length - 1];
      const next = ([[1, 0], [-1, 0], [0, 1], [0, -1]] as const)
        .map(([dc, dr]) => [c + dc, r + dr] as [number, number])
        .filter(([x, y]) => x >= 0 && y >= 0 && x < RCOLS && y < RROWS && !seen[y][x] && inZ(x, y) === zone);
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
  };
  carve(start.c, start.r);
  carve(hz0.c0, hz0.r0);
  // 고리 몇 개 — 벽을 따라가서는 못 가는 '떠 있는 타일' 이 생길 수 있음(구역 벽은 그대로)
  for (let k = 0; k < 4; k++) {
    const c = rnd(RCOLS - 1), r = rnd(RROWS - 1);
    if (Math.random() < 0.5) {
      if (inZ(c, r) === inZ(c + 1, r)) e[r][c] = false;
    } else if (inZ(c, r) === inZ(c, r + 1)) s[r][c] = false;
  }
  // 구역 입구 — 구역 둘레 중 한 곳을 엶, 안쪽 타일이 빨강
  const doors: [number, number, RSide][] = [];
  for (let r = hz0.r0; r < hz0.r0 + HZ_H; r++) for (let c = hz0.c0; c < hz0.c0 + HZ_W; c++)
    for (const d of ORDER) {
      const [dc, dr] = DIRS[d];
      const x = c + dc, y = r + dr;
      if (x >= 0 && y >= 0 && x < RCOLS && y < RROWS && !inZ(x, y)) doors.push([c, r, d]);
    }
  const [dc0, dr0, dd] = doors[rnd(doors.length)];
  if (dd === 'E') e[dr0][dc0] = false;
  else if (dd === 'W') e[dr0][dc0 - 1] = false;
  else if (dd === 'S') s[dr0][dc0] = false;
  else s[dr0 - 1][dc0] = false;
  const tiles: Tile[][] = Array.from({ length: RROWS }, () => Array(RCOLS).fill('') as Tile[]);
  tiles[start.r][start.c] = 'start';
  tiles[dr0][dc0] = 'red';
  const ws = { e, s };
  const open = (c: number, r: number) => ORDER.filter((d) => !wallAt(ws, c, r, d)).length;
  const free = () => {
    const out: [number, number][] = [];
    for (let r = 0; r < RROWS; r++) for (let c = 0; c < RCOLS; c++) if (!tiles[r][c] && !inZ(c, r) && Math.abs(c - start.c) + Math.abs(r - start.r) > 1) out.push([c, r]);
    return out;
  };
  const el = Array.from({ length: RROWS }, () => Array(RCOLS).fill(0) as number[]);
  const ramps: RMaze['ramps'] = [];
  const stairs: RMaze['stairs'] = [];
  const busy = (c: number, r: number) => !!tiles[r][c] || inZ(c, r) || Math.abs(c - start.c) + Math.abs(r - start.r) <= 1 || ramps.some((q) => q.c === c && q.r === r) || el[r][c] > 0 || stairs.some((q) => q.c === c && q.r === r);
  // 검정 — 막다른 타일(열린 쪽 하나)이라 막아도 다른 타일로 가는 길이 끊기지 않음
  const ends = free().filter(([c, r]) => open(c, r) === 1);
  if (ends.length) {
    const [c, r] = ends[rnd(ends.length)];
    tiles[r][c] = 'black';
  }
  // 경사로 — 곧은 길 타일 셋: 오르막 · 올라간 평평한 타일 · 내리막(꼭대기가 뾰족하지 않게, 끝은 평평한 타일 — 규정 4.4.4)
  const runs: [number, number, RSide][] = [];
  for (let r = 0; r < RROWS; r++) for (let c = 0; c < RCOLS; c++)
    for (const d of ['E', 'S'] as RSide[]) {
      const [dc, dr] = DIRS[d];
      const a: [number, number][] = [[c, r], [c + dc, r + dr], [c + 2 * dc, r + 2 * dr]];
      if (a.some(([x, y]) => x >= RCOLS || y >= RROWS || busy(x, y))) continue;
      if (wallAt(ws, c, r, d) || wallAt(ws, c + dc, r + dr, d)) continue;
      // 옆은 벽 — 올라간 타일에서 옆으로 떨어지지 않게
      const sides: RSide[] = d === 'E' ? ['N', 'S'] : ['E', 'W'];
      if (a.some(([x, y]) => sides.some((q) => !wallAt(ws, x, y, q)))) continue;
      // 앞뒤 끝도 열려 있어야 지나갈 수 있음 — 길 가운데의 경사로
      const back = d === 'E' ? 'W' : 'N';
      if (wallAt(ws, c, r, back) || wallAt(ws, c + 2 * dc, r + 2 * dr, d)) continue;
      runs.push([c, r, d]);
    }
  if (runs.length) {
    const [c, r, d] = runs[rnd(runs.length)];
    const [dc, dr] = DIRS[d];
    const back: RSide = d === 'E' ? 'W' : 'N';
    ramps.push({ c, r, dir: d, h0: 0, h1: RAMP_RISE });
    el[r + dr][c + dc] = RAMP_RISE;
    ramps.push({ c: c + 2 * dc, r: r + 2 * dr, dir: back, h0: 0, h1: RAMP_RISE });
  }
  // 계단(꼭대기가 있는 계단 한 타일) — 앞뒤가 열린 곧은 길 타일
  const straight = free().filter(([c, r]) => !busy(c, r) && ((!wallAt(ws, c, r, 'E') && !wallAt(ws, c, r, 'W') && wallAt(ws, c, r, 'N') && wallAt(ws, c, r, 'S')) || (!wallAt(ws, c, r, 'N') && !wallAt(ws, c, r, 'S') && wallAt(ws, c, r, 'E') && wallAt(ws, c, r, 'W'))));
  if (straight.length) {
    const [c, r] = straight[rnd(straight.length)];
    stairs.push({ c, r, ew: !wallAt(ws, c, r, 'E') });
  }
  const pick = (t: Tile) => {
    const f = free().filter(([c, r]) => !busy(c, r));
    if (!f.length) return;
    const [c, r] = f[rnd(f.length)];
    tiles[r][c] = t;
  };
  pick('blue');
  pick('silver');
  pick('silver');
  const h = !wallAt(ws, start.c, start.r, 'N') ? -Math.PI / 2 : 0;
  const m: RMaze = { e, s, tiles, start: { ...start, h }, bumps: [], victims: [], hz: { ...hz0, door: { c: dc0, r: dr0, side: dd } }, el, ramps, stairs, debris: [], obst: [] };
  const obst = m.obst!, debris = m.debris!;
  // 과속방지턱 — 구역 밖 색 없는 타일 둘(높이 1 cm), 구역 안 하나(위험 구역은 2 cm — 규정 4.4.1)
  const bumpAt = (c: number, r: number, bh: number) => {
    const ew = !wallAt(m, c, r, 'E') || !wallAt(m, c, r, 'W');
    const cx = c * RT + RT / 2, cz = r * RT + RT / 2;
    m.bumps.push(ew ? { x0: cx, z0: cz - 12, x1: cx, z1: cz + 12, c, r, h: bh } : { x0: cx - 12, z0: cz, x1: cx + 12, z1: cz, c, r, h: bh });
  };
  const plain = free().filter(([c, r]) => !busy(c, r));
  for (let k = 0; k < 2 && plain.length; k++) {
    const [c, r] = plain.splice(rnd(plain.length), 1)[0];
    bumpAt(c, r, 1);
  }
  const zt: [number, number][] = [];
  for (let r = hz0.r0; r < hz0.r0 + HZ_H; r++) for (let c = hz0.c0; c < hz0.c0 + HZ_W; c++) if (tiles[r][c] !== 'red') zt.push([c, r]);
  const zb = zt.splice(rnd(zt.length), 1)[0];
  bumpAt(zb[0], zb[1], 2);
  // 장애물 — 구역 안 다른 타일의 바깥 구석(벽 둘에 붙음, 규정 4.4.2)
  for (const [c, r] of zt.sort(() => Math.random() - 0.5)) {
    const corners = ([['N', 'W'], ['N', 'E'], ['S', 'W'], ['S', 'E']] as RSide[][]).filter(([a, b]) => wallAt(m, c, r, a) && wallAt(m, c, r, b));
    if (!corners.length) continue;
    const [a, b] = corners[rnd(corners.length)];
    const x0 = b === 'W' ? c * RT + RWALL_T / 2 : (c + 1) * RT - RWALL_T / 2 - OBST_S;
    const z0 = a === 'N' ? r * RT + RWALL_T / 2 : (r + 1) * RT - RWALL_T / 2 - OBST_S;
    obst.push({ x0, z0, x1: x0 + OBST_S, z1: z0 + OBST_S, c, r });
    break;
  }
  // 잔해(이쑤시개, 높이 1 cm 아래) — 위험 구역 안에만(규정 4.4.3)
  for (let k = 0; k < 4; k++) {
    const c = hz0.c0 + rnd(HZ_W), r = hz0.r0 + rnd(HZ_H);
    const x = c * RT + 6 + Math.random() * (RT - 12), z = r * RT + 6 + Math.random() * (RT - 12);
    const a = Math.random() * Math.PI;
    debris.push({ x0: x - Math.cos(a) * 2.5, z0: z - Math.sin(a) * 2.5, x1: x + Math.cos(a) * 2.5, z1: z + Math.sin(a) * 2.5 });
  }
  // 피해자 6명 — 서로 다른 타일의 벽 면, 색 타일 · 과속방지턱 · 장애물 · 경사로 · 계단 타일을 보지 않음(규정 4.4.6)
  const lin = linearTiles(m);
  const faces: [number, number, RSide][] = [];
  for (let r = 0; r < RROWS; r++) for (let c = 0; c < RCOLS; c++) {
    if (tiles[r][c] && tiles[r][c] !== 'start') continue;
    if (m.bumps.some((b) => b.c === c && b.r === r)) continue;
    if (obst.some((b) => b.c === c && b.r === r) || ramps.some((q) => q.c === c && q.r === r) || stairs.some((q) => q.c === c && q.r === r) || el[r][c] > 0) continue;
    for (const d of ORDER) if (wallAt(m, c, r, d)) faces.push([c, r, d]);
  }
  const used = new Set<string>();
  const kinds: Victim['kind'][] = ['smiley', 'smiley', 'smiley', 'cog', 'cog', 'cog'];
  const states = [2, 1, 0, 2, 1, 0].sort(() => Math.random() - 0.5);
  for (let k = 0; k < kinds.length && faces.length; k++) {
    let f: [number, number, RSide] | undefined;
    for (let t = 0; t < 50; t++) {
      const q = faces[rnd(faces.length)];
      if (!used.has(q[0] + ',' + q[1])) {
        f = q;
        break;
      }
    }
    if (!f) break;
    used.add(f[0] + ',' + f[1]);
    const [c, r, d] = f;
    const [dc, dr] = DIRS[d];
    const off = (Math.random() - 0.5) * 8;
    const cx = c * RT + RT / 2, cz = r * RT + RT / 2;
    const x = cx + dc * (RT / 2 - RWALL_T / 2) + (dr ? off : 0);
    const z = cz + dr * (RT / 2 - RWALL_T / 2) + (dc ? off : 0);
    const state = states[k];
    m.victims.push({ c, r, side: d, x, z, nx: -dc, nz: -dr, kind: kinds[k], state, rings: ringsFor(state), floating: !lin[r][c], rot: Math.round((Math.random() - 0.5) * 60) });
  }
  return m;
}

/** 합이 상태 값(2 · 1 · 0)이 되는 고리 5개(값 −2 ~ 2) */
function ringsFor(v: number): number[] {
  for (;;) {
    const a = Array.from({ length: 5 }, () => rnd(5) - 2);
    if (a.reduce((x, y) => x + y, 0) === v) return a;
  }
}
export const RING_COL: Record<number, string> = { [-2]: '#111111', [-1]: '#dc2626', 0: '#facc15', 1: '#16a34a', 2: '#2563eb' };

/** 벽 상자 */
export function rmazeWalls(m: RMaze): Box[] {
  const t = RWALL_T / 2;
  const out: Box[] = [];
  const hz = (c: number, r: number) => out.push({ x0: c * RT - t, z0: r * RT - t, x1: (c + 1) * RT + t, z1: r * RT + t });
  const vt = (c: number, r: number) => out.push({ x0: c * RT - t, z0: r * RT - t, x1: c * RT + t, z1: (r + 1) * RT + t });
  for (let c = 0; c < RCOLS; c++) hz(c, 0);
  for (let r = 0; r < RROWS; r++) vt(0, r);
  for (let r = 0; r < RROWS; r++) for (let c = 0; c < RCOLS; c++) {
    if (m.e[r][c]) vt(c + 1, r);
    if (m.s[r][c]) hz(c, r + 1);
  }
  return out;
}

export const rCell = (x: number, z: number): [number, number] | null => {
  const c = Math.floor(x / RT), r = Math.floor(z / RT);
  return c >= 0 && r >= 0 && c < RCOLS && r < RROWS ? [c, r] : null;
};
export function rmazeStart(m: RMaze): { x: number; z: number; h: number } {
  return { x: m.start.c * RT + RT / 2, z: m.start.r * RT + RT / 2, h: m.start.h };
}

/** (x, z) 바닥 높이(cm) — 경사로 · 올라간 타일 · 계단 */
export function rmazeH(m: RMaze, x: number, z: number): number {
  const at = rCell(x, z);
  if (!at) return 0;
  const [c, r] = at;
  const cx = c * RT + RT / 2, cz = r * RT + RT / 2;
  const rp = m.ramps?.find((q) => q.c === c && q.r === r);
  if (rp) {
    const [dc, dr] = DIRS[rp.dir];
    const u = Math.max(0, Math.min(1, ((x - cx) * dc + (z - cz) * dr) / RT + 0.5));
    return rp.h0 + (rp.h1 - rp.h0) * u;
  }
  const sp = m.stairs?.find((q) => q.c === c && q.r === r);
  if (sp) {
    const u = sp.ew ? x - c * RT : z - r * RT;
    return u < STEP_L || u > RT - STEP_L ? STEP_H : 2 * STEP_H;
  }
  return m.el?.[r]?.[c] ?? 0;
}

/** 계단 턱 — 바퀴가 넘는 선(과속방지턱처럼) */
export function stairEdges(m: RMaze): { x0: number; z0: number; x1: number; z1: number }[] {
  const out: { x0: number; z0: number; x1: number; z1: number }[] = [];
  for (const q of m.stairs ?? []) {
    for (const u of [0, STEP_L, RT - STEP_L, RT]) {
      if (q.ew) out.push({ x0: q.c * RT + u, z0: q.r * RT + 1, x1: q.c * RT + u, z1: (q.r + 1) * RT - 1 });
      else out.push({ x0: q.c * RT + 1, z0: q.r * RT + u, x1: (q.c + 1) * RT - 1, z1: q.r * RT + u });
    }
  }
  return out;
}

const TILE_COL: Record<Tile, string> = { '': '#ffffff', start: '#ffffff', black: '#111111', blue: '#2563eb', silver: '#c0c6cf', red: '#dc2626' };

/** 바닥 그림 */
export function drawRMaze(g: CanvasRenderingContext2D, m: RMaze, label: (ko: string, en: string) => string): void {
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, RW, RD);
  g.strokeStyle = '#e5e7eb';
  g.lineWidth = 0.2;
  for (let c = 1; c < RCOLS; c++) {
    g.beginPath();
    g.moveTo(c * RT, 0);
    g.lineTo(c * RT, RD);
    g.stroke();
  }
  for (let r = 1; r < RROWS; r++) {
    g.beginPath();
    g.moveTo(0, r * RT);
    g.lineTo(RW, r * RT);
    g.stroke();
  }
  for (let r = 0; r < RROWS; r++) for (let c = 0; c < RCOLS; c++) {
    const t = m.tiles[r][c];
    if (!t || t === 'start') continue;
    g.fillStyle = TILE_COL[t];
    g.fillRect(c * RT + 0.5, r * RT + 0.5, RT - 1, RT - 1);
    if (t === 'silver') {
      // 은색 — 옅은 빗금으로 반짝이는 느낌
      g.strokeStyle = 'rgba(255,255,255,0.7)';
      g.lineWidth = 0.6;
      for (let k = -RT; k < RT; k += 4) {
        g.beginPath();
        g.moveTo(c * RT + Math.max(0, k), r * RT + Math.max(0, -k));
        g.lineTo(c * RT + Math.min(RT, RT + k), r * RT + Math.min(RT, RT - k));
        g.stroke();
      }
    }
  }
  // 경사로(오르막 쪽이 진하게) · 올라간 타일 · 계단 턱
  for (const q of m.ramps ?? []) {
    const [dc, dr] = DIRS[q.dir];
    const x0 = q.c * RT, z0 = q.r * RT;
    const gr = g.createLinearGradient(x0 + RT / 2 - (dc * RT) / 2, z0 + RT / 2 - (dr * RT) / 2, x0 + RT / 2 + (dc * RT) / 2, z0 + RT / 2 + (dr * RT) / 2);
    gr.addColorStop(0, '#f8fafc');
    gr.addColorStop(1, '#e2e8f0');
    g.fillStyle = gr;
    g.fillRect(x0 + 0.5, z0 + 0.5, RT - 1, RT - 1);
    // 오르막 화살표
    g.save();
    g.translate(x0 + RT / 2, z0 + RT / 2);
    g.rotate(Math.atan2(dr, dc));
    g.strokeStyle = '#64748b';
    g.lineWidth = 0.6;
    for (const o of [-5, 0, 5]) {
      g.beginPath();
      g.moveTo(o - 2, -4);
      g.lineTo(o + 1, 0);
      g.lineTo(o - 2, 4);
      g.stroke();
    }
    g.restore();
  }
  for (let r = 0; r < RROWS; r++) for (let c = 0; c < RCOLS; c++) {
    if (!(m.el?.[r]?.[c] ?? 0)) continue;
    g.fillStyle = '#eef2f7';
    g.fillRect(c * RT + 0.5, r * RT + 0.5, RT - 1, RT - 1);
  }
  for (const q of m.stairs ?? []) {
    g.fillStyle = '#f8fafc';
    g.fillRect(q.c * RT + 0.5, q.r * RT + 0.5, RT - 1, RT - 1);
    g.fillStyle = '#eef2f7';
    if (q.ew) g.fillRect(q.c * RT + STEP_L, q.r * RT + 0.5, RT - 2 * STEP_L, RT - 1);
    else g.fillRect(q.c * RT + 0.5, q.r * RT + STEP_L, RT - 1, RT - 2 * STEP_L);
  }
  g.strokeStyle = '#64748b';
  g.lineWidth = 0.4;
  for (const b of stairEdges(m)) {
    g.beginPath();
    g.moveTo(b.x0, b.z0);
    g.lineTo(b.x1, b.z1);
    g.stroke();
  }
  // 잔해(이쑤시개) · 장애물
  g.strokeStyle = '#a16207';
  g.lineWidth = 0.5;
  for (const d of m.debris ?? []) {
    g.beginPath();
    g.moveTo(d.x0, d.z0);
    g.lineTo(d.x1, d.z1);
    g.stroke();
  }
  g.fillStyle = '#7c3aed';
  for (const b of m.obst ?? []) g.fillRect(b.x0, b.z0, b.x1 - b.x0, b.z1 - b.z0);
  // 위험 구역 — 옅은 주황 테두리(그림에서 알아보게)
  if (m.hz) {
    g.strokeStyle = '#f97316';
    g.lineWidth = 0.6;
    g.setLineDash([2, 1.2]);
    g.strokeRect(m.hz.c0 * RT + 1.5, m.hz.r0 * RT + 1.5, HZ_W * RT - 3, HZ_H * RT - 3);
    g.setLineDash([]);
    g.fillStyle = '#f97316';
    g.font = 'bold 3px sans-serif';
    g.textAlign = 'center';
    g.fillText(label('위험 구역', 'HAZARD'), m.hz.c0 * RT + (HZ_W * RT) / 2, m.hz.r0 * RT + 5);
  }
  const sx = m.start.c * RT, sz = m.start.r * RT;
  g.strokeStyle = '#94a3b8';
  g.lineWidth = 0.4;
  g.setLineDash([1.5, 1]);
  g.strokeRect(sx + 2, sz + 2, RT - 4, RT - 4);
  g.setLineDash([]);
  g.fillStyle = '#94a3b8';
  g.font = 'bold 3.5px sans-serif';
  g.textAlign = 'center';
  g.fillText(label('출발', 'START'), sx + RT / 2, sz + 6.5);
}

/** 피해자 그림(정사각 캔버스, 가운데) — 스마일 · 동심원 */
export function drawVictim(g: CanvasRenderingContext2D, v: Victim, size: number): void {
  const c = size / 2;
  g.save();
  g.translate(c, c);
  g.rotate((v.rot * Math.PI) / 180);
  if (v.kind === 'cog') {
    for (let i = 4; i >= 0; i--) {
      g.fillStyle = RING_COL[v.rings[i]];
      g.beginPath();
      g.arc(0, 0, (size * 0.5 * (i + 1)) / 5, 0, Math.PI * 2);
      g.fill();
    }
  } else {
    // 스마일 — 지름 4 cm, 벽과 대비되는 검정 선
    const R = size * 0.46;
    g.strokeStyle = '#111111';
    g.lineWidth = size * 0.06;
    g.beginPath();
    g.arc(0, 0, R, 0, Math.PI * 2);
    g.stroke();
    g.fillStyle = '#111111';
    for (const ex of [-1, 1]) {
      g.beginPath();
      g.arc(ex * R * 0.38, -R * 0.28, R * 0.11, 0, Math.PI * 2);
      g.fill();
    }
    g.beginPath();
    const y = R * 0.38, w = R * 0.5;
    if (v.state === 0) g.arc(0, y - R * 0.3, w, 0.15 * Math.PI, 0.85 * Math.PI);
    else if (v.state === 2) g.arc(0, y + R * 0.38, w, 1.15 * Math.PI, 1.85 * Math.PI);
    else {
      g.moveTo(-w, y);
      g.lineTo(w, y);
    }
    g.stroke();
  }
  g.restore();
}

export interface Kit {
  x: number;
  z: number;
}

/** 경기 — 시간 · 점수 · 진행 실패 */
export class RMazeMatch {
  time = 0;
  over = false;
  /** 탈출 보너스로 끝남 */
  exited = false;
  /** 진행 실패 이유(검정 타일 · 파랑에서 안 멈춤) — 다시 실행하면 체크포인트에서 */
  fail: '' | 'black' | 'blue' = '';
  lops = 0;
  found = new Set<number>();
  misids = 0;
  checkpoints = new Set<string>();
  /** 파랑 — 타일별로 몇 번 점수를 얻었나 */
  blues = new Map<string, number>();
  bumpsDone = new Set<number>();
  /** 점수 받은 경사로 · 계단 타일('c,r') */
  rampsDone = new Set<string>();
  stairsDone = new Set<string>();
  /** 위험 구역에 들어갔나 */
  inHz = false;
  kits: Kit[] = [];
  /** 피해자별 점수 받은 키트 수 */
  kitPts = new Map<number, number>();
  notes: string[] = [];
  /** 마지막으로 지난 체크포인트(없으면 출발) */
  cp: [number, number];
  private cur: [number, number] | null = null;
  /** 지금 타일에 들어오기 전 타일 */
  private from: [number, number] | null = null;
  private left = false;
  private blueAt: string | null = null;
  private blueStill = 0;
  private bumpAt = -1;
  private last: { x: number; z: number; h: number } | null = null;
  private still = 0;
  // 불빛
  private ledOn = false;
  private sinceToggle = 0;
  private toggles = 0;
  private blinkT = 0;
  private blinkStill = true;
  /** 깜빡이기 시작한 자리 — 끝날 때까지 2 cm · 5° 넘게 움직이면 '움직임' */
  private blinkAt: { x: number; z: number; h: number } | null = null;
  private blinkDrift = 0;
  /** 마지막으로 깜빡인 자리 — 끝난 뒤 움직여도 이 자리로 판단 */
  private blinkEnd: { x: number; z: number } | null = null;
  private steadyT = 0;
  private sessionDone = false;
  constructor(public m: RMaze) {
    this.cp = [m.start.c, m.start.r];
  }

  private note(t: string) {
    this.notes.push(t);
    if (this.notes.length > 6) this.notes.shift();
  }

  /** 한 걸음 — 로봇 자리 · 몸 반지름 · 불빛 색(''=꺼짐) */
  update(dt: number, x: number, z: number, h: number, radius: number, led: string, L: (ko: string, en: string) => string): void {
    if (this.over || this.fail) return;
    this.time += dt;
    if (this.time >= RMATCH_MS) {
      this.time = RMATCH_MS;
      this.finish();
      return;
    }
    const moved = this.last ? Math.hypot(x - this.last.x, z - this.last.z) + Math.abs(Math.atan2(Math.sin(h - this.last.h), Math.cos(h - this.last.h))) * 5 : 0;
    this.last = { x, z, h };
    const isStill = moved < 0.05;
    this.still = isStill ? this.still + dt : 0;
    const at = rCell(x, z);
    if (at && (!this.cur || at[0] !== this.cur[0] || at[1] !== this.cur[1])) this.enter(at, L);
    // 파랑 — 한 번 5초 멈췄으면 그대로(떠나려고 움직여도 지우지 않음)
    if (this.blueAt && at && at[0] + ',' + at[1] === this.blueAt && this.blueStill < 5000) this.blueStill = isStill ? this.blueStill + dt : 0;
    this.light(dt, x, z, h, isStill, led, L);
    this.scoreKits(x, z, radius);
  }

  private enter(at: [number, number], L: (ko: string, en: string) => string) {
    const [c, r] = at;
    const t = this.m.tiles[r][c];
    const key = c + ',' + r;
    if (this.cur) {
      if (t !== 'start') this.left = true;
      // 파랑 — 5초 멈춘 뒤에 다른 타일로 가야 점수, 아니면 진행 실패
      if (this.blueAt && this.blueAt !== key) {
        if (this.blueStill >= 5000) {
          const n = this.blues.get(this.blueAt) ?? 0;
          this.blues.set(this.blueAt, n + 1);
          this.note(L('🟦 파랑 타일에서 5초 멈춤 ✔', '🟦 Stopped 5 s on the blue tile ✔'));
          this.blueAt = null;
        } else {
          this.lop('blue');
          return;
        }
      }
      // 경사로 · 계단 — 들어온 타일이 아닌 평평한 타일로 나가면 점수(규정 4.4.4 · 4.4.5)
      const [pc, pr] = this.cur;
      const pk = pc + ',' + pr;
      const slope = (cc: number, rr: number) => !!this.m.ramps?.some((q) => q.c === cc && q.r === rr) || !!this.m.stairs?.some((q) => q.c === cc && q.r === rr);
      if (slope(pc, pr) && !slope(c, r) && !(this.from && this.from[0] === c && this.from[1] === r)) {
        const isRamp = !!this.m.ramps?.some((q) => q.c === pc && q.r === pr);
        const set = isRamp ? this.rampsDone : this.stairsDone;
        if (!set.has(pk)) this.note(isRamp ? L('⛰️ 경사로 지남 +10', '⛰️ Ramp scored +10') : L('🪜 계단 지남 +10', '🪜 Stairs scored +10'));
        set.add(pk);
      }
      // 과속방지턱 — 넘은 뒤 다른 타일로
      if (this.bumpAt >= 0) {
        if (!this.bumpsDone.has(this.bumpAt)) this.note(L('〰️ 과속방지턱 넘음 +5', '〰️ Speed bump crossed +5'));
        this.bumpsDone.add(this.bumpAt);
        this.bumpAt = -1;
      }
    }
    this.from = this.cur;
    this.cur = at;
    if (t === 'red' && !this.inHz) {
      this.inHz = true;
      this.note(L('🟥 위험 구역에 들어감', '🟥 Entered the hazard zone'));
    }
    if (t === 'black') {
      this.lop('black');
      return;
    }
    if (t === 'blue') {
      this.blueAt = key;
      this.blueStill = 0;
    }
    if (t === 'silver') {
      this.cp = [c, r];
      if (!this.checkpoints.has(key)) this.note(L('🪙 체크포인트 +10', '🪙 Checkpoint +10'));
      this.checkpoints.add(key);
    }
    const bi = this.m.bumps.findIndex((b) => b.c === c && b.r === r);
    if (bi >= 0) this.bumpAt = bi;
  }

  private lop(why: 'black' | 'blue') {
    this.fail = why;
    this.lops++;
  }
  /** 진행 실패 뒤 다시 — 마지막 체크포인트 타일 가운데에서(방향은 아무렇게나 됨) */
  restart(): { x: number; z: number } {
    this.fail = '';
    this.cur = null;
    this.from = null;
    this.blueAt = null;
    this.bumpAt = -1;
    this.last = null;
    this.resetLight();
    return { x: this.cp[0] * RT + RT / 2, z: this.cp[1] * RT + RT / 2 };
  }

  private resetLight() {
    this.toggles = 0;
    this.blinkT = 0;
    this.steadyT = 0;
    this.blinkStill = true;
    this.blinkAt = null;
    this.blinkDrift = 0;
    this.blinkEnd = null;
    this.sessionDone = false;
    this.sinceToggle = 0;
  }

  /** 피해자 찾기 반원 안인가 */
  inArea(v: Victim, x: number, z: number, extra = 0): boolean {
    const dx = x - v.x, dz = z - v.z;
    return dx * v.nx + dz * v.nz > 0 && Math.hypot(dx, dz) <= VIC_R + extra;
  }

  private light(dt: number, x: number, z: number, h: number, isStill: boolean, led: string, L: (ko: string, en: string) => string) {
    const on = led !== '';
    this.sinceToggle += dt;
    if (on !== this.ledOn) {
      this.ledOn = on;
      // 0.3 ~ 0.8 초 사이로 바뀌면 깜빡임으로 셈
      if (this.sinceToggle >= 300 && this.sinceToggle <= 800) {
        // 처음 꺼질 때 — 처음 켜 있던 시간부터 셈
        if (this.toggles === 0) {
          this.blinkT = this.sinceToggle;
          this.blinkAt = { x, z, h };
        }
        this.toggles++;
      } else if (on) this.resetLight();
      this.sinceToggle = 0;
      this.steadyT = 0;
    }
    if (this.toggles > 0) {
      // 불이 켜 있는 동안과 켜고 끄는 순간에만 봄 — 마지막으로 끈 뒤(깜빡임이 끝남) 바로 움직이는 것은 괜찮음
      const b = on || this.sinceToggle === 0 ? this.blinkAt : null;
      if (b) this.blinkEnd = { x, z };
      if (b) this.blinkDrift = Math.max(this.blinkDrift, Math.hypot(x - b.x, z - b.z));
      // 각은 한 바퀴(2π)씩 건너뛸 수 있어 차이를 −π ~ π 로
      const dh = b ? Math.abs(Math.atan2(Math.sin(h - b.h), Math.cos(h - b.h))) : 0;
      if (b && (Math.hypot(x - b.x, z - b.z) > 2 || dh > 0.17)) this.blinkStill = false;
      this.blinkT += dt;
      if (this.sinceToggle <= 900) return;
      // 깜빡임이 끝남 — 0.5초 켜고 끄기를 5초쯤(4초 넘게) 했으면 찾은 것으로 봄
      const span = this.blinkT - this.sinceToggle;
      const ok = this.toggles >= 7 && span >= 4000;
      const still = this.blinkStill;
      const drift = Math.round(this.blinkDrift * 10) / 10;
      const end = this.blinkEnd ?? { x, z };
      this.resetLight();
      if (!ok) return;
      if (!still) {
        this.misid(L(`불빛을 깜빡이는 동안 움직임(${drift} cm)`, `Moved while blinking (${drift} cm)`), L);
        return;
      }
      const i = this.m.victims.findIndex((v) => this.inArea(v, end.x, end.z, 4));
      if (i < 0) this.misid(L('피해자 앞이 아님', 'Not in front of a victim'), L);
      else if (!this.found.has(i)) {
        this.found.add(i);
        const v = this.m.victims[i];
        this.note(L(`👤 피해자 찾음 +${this.victimPts(i)} (${stateKo(v.state)})`, `👤 Victim identified +${this.victimPts(i)} (${stateEn(v.state)})`));
      }
      return;
    }
    // 켠 채로 — 출발 타일에서 5초 멈추면 탈출 보너스, 다른 곳이면 잘못 씀
    if (on && isStill) {
      this.steadyT += dt;
      if (this.steadyT >= 5000 && !this.sessionDone) {
        this.sessionDone = true;
        const at = rCell(x, z);
        if (at && at[0] === this.m.start.c && at[1] === this.m.start.r && this.left) {
          this.exited = true;
          this.note(L('🏁 탈출 보너스', '🏁 Exit bonus'));
          this.finish();
        } else this.misid(L('불을 켠 채 5초 — 출발 타일이 아님', 'Light on for 5 s away from the start tile'), L);
      }
    } else if (!on) {
      this.steadyT = 0;
      if (this.sinceToggle > 900) this.sessionDone = false;
    }
  }

  private misid(why: string, L: (ko: string, en: string) => string) {
    this.misids++;
    this.note(L('❌ 잘못 찾음 −5 — ', '❌ Misidentification −5: ') + why);
  }

  /** 떨어뜨린 키트 — 로봇이 반원을 벗어나고 피해자를 찾았으면 점수 */
  dropKit(k: Kit) {
    this.kits.push(k);
  }
  private scoreKits(x: number, z: number, radius: number) {
    this.m.victims.forEach((v, i) => {
      if (!this.found.has(i) || v.state === 0) return;
      if (this.inArea(v, x, z, radius)) return;
      const n = this.kits.filter((k) => this.inArea(v, k.x, k.z)).length;
      const cap = v.state === 2 ? 2 : 1;
      const now = Math.min(n, cap);
      if (now > (this.kitPts.get(i) ?? 0)) this.kitPts.set(i, now);
    });
  }

  victimPts(i: number): number {
    const v = this.m.victims[i];
    return (v.kind === 'cog' ? 10 : 5) * (v.floating ? 3 : 1);
  }
  get kitScore(): number {
    let s = 0;
    this.kitPts.forEach((n, i) => {
      const v = this.m.victims[i];
      s += v.state === 2 ? (n >= 2 ? 30 : n ? 10 : 0) : n ? 10 : 0;
    });
    return s;
  }
  get kitCount(): number {
    let s = 0;
    this.kitPts.forEach((n) => (s += n));
    return s;
  }
  /** 파랑 점수 — 같은 타일을 다시 하면 10점씩 덜 */
  get blueScore(): number {
    let s = 0;
    this.blues.forEach((n) => {
      for (let k = 0; k < n; k++) s += Math.max(0, 30 - 10 * k);
    });
    return s;
  }
  get blueOnce(): number {
    let n = 0;
    this.blues.forEach((k) => (n += k === 1 ? 1 : 0));
    return n;
  }
  get victimScore(): number {
    let s = 0;
    this.found.forEach((i) => (s += this.victimPts(i)));
    return s;
  }
  get runScore(): number {
    return Math.max(0, this.victimScore + this.kitScore + this.blueScore + this.bumpsDone.size * 5 + (this.rampsDone.size + this.stairsDone.size) * 10 + this.checkpoints.size * 10 - this.misids * 5);
  }
  get reliability(): number {
    return Math.max(0, this.found.size * 10 + this.kitCount * 10 + this.blueOnce * 10 - this.lops * 15);
  }
  get exitBonus(): number {
    return this.exited ? this.found.size * 10 + this.blueOnce * 10 + (this.rampsDone.size + this.stairsDone.size) * 5 : 0;
  }
  get total(): number {
    return this.runScore + (this.over ? this.reliability : 0) + this.exitBonus;
  }
  /** 프로그램이 끝났을 때 — 시간이 남아도 경기 끝으로 봄(신뢰 보너스 더함) */
  finish(): void {
    this.over = true;
  }
}

const stateKo = (s: number) => ['다치지 않음', '안정', '다침'][s];
const stateEn = (s: number) => ['unharmed', 'stable', 'harmed'][s];
export const victimLabel = (v: Victim, L: (ko: string, en: string) => string) => (v.kind === 'cog' ? L('동심원', 'rings') : L('스마일', 'smiley')) + ' · ' + L(stateKo(v.state), stateEn(v.state));
