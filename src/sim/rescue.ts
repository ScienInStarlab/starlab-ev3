// 레스큐 베이직 연습 경기장 — 60 × 60 cm 타일을 이어 붙인 코스, 장애물(출입문 · 페트병 · 언덕 · 과속방지턱),
// 조난자 캔 구조, 점수(방 통과 · 구조 · 3분). 타일 그림은 모두 여기서 새로 그림(대회 자료의 그림 · 로고를 쓰지 않음).
// 단위 cm, x 오른쪽 · z 아래쪽(drive.ts 와 같음). 타일 안 좌표 (u, v) 는 0 ~ 60, 기본 방향은 왼쪽(W)으로 들어옴.
import type { Box, Disc } from './drive';

export const TILE = 60;
export const LINE = 1.9;
/** 조난자 = 코코팜 캔(240 ml 슬림캔, 내용물이 든 채) — 지름 5.3 cm · 높이 13.2 cm */
export const CAN_R = 2.65;
export const CAN_H = 13.2;
export const MATCH_MS = 180_000;

export type Side = 'W' | 'E' | 'N' | 'S';
export type TileKind = 'start' | 'straight' | 'gap' | 'curve' | 'sharp' | 'zigzag' | 'peak' | 'square' | 'diamond' | 'circle' | 'deadend' | 'victim'
  // 레스큐 베이직 규정의 타일(선 모양만 따라 새로 그림)
  | 'hook' | 'ladderc' | 'hillc' | 'hill' | 'box' | 'snake' | 'rhombus' | 'arc' | 'ring' | 'ladder';
export type Obstacle = 'gate' | 'ramp' | 'bumps';
export interface Place { k: TileKind; r: number; f?: boolean; ob?: Obstacle }
export interface Course { cols: number; rows: number; tiles: (Place | null)[] }

export const KINDS: Record<TileKind, { ko: string; en: string; ends: Side[] }> = {
  start: { ko: '출발', en: 'Start', ends: ['E'] },
  straight: { ko: '직선', en: 'Straight', ends: ['W', 'E'] },
  gap: { ko: '선 끊김', en: 'Line gap', ends: ['W', 'E'] },
  curve: { ko: '곡선', en: 'Curve', ends: ['W', 'S'] },
  sharp: { ko: '직각', en: 'Right angle', ends: ['W', 'S'] },
  zigzag: { ko: '지그재그', en: 'Zigzag', ends: ['W', 'E'] },
  peak: { ko: '뾰족 산', en: 'Peak', ends: ['W', 'E'] },
  square: { ko: '네모 (기둥)', en: 'Square (pillar)', ends: ['W', 'E'] },
  diamond: { ko: '마름모 갈림길', en: 'Diamond split', ends: ['W', 'E'] },
  circle: { ko: '원 갈림길', en: 'Circle split', ends: ['W', 'E'] },
  deadend: { ko: '막다른 길', en: 'Dead end', ends: ['W', 'S'] },
  victim: { ko: '조난자 방', en: 'Rescue room', ends: ['S'] },
  hook: { ko: '갈고리 꺾임', en: 'Hook turn', ends: ['W', 'S'] },
  ladderc: { ko: '사다리 꺾임 (표시)', en: 'Ladder turn (marks)', ends: ['W', 'S'] },
  hillc: { ko: '산 꺾임', en: 'Hill turn', ends: ['W', 'S'] },
  hill: { ko: '산', en: 'Hill', ends: ['W', 'E'] },
  box: { ko: '네모', en: 'Box', ends: ['N', 'S'] },
  snake: { ko: 'S자', en: 'S bend', ends: ['W', 'E'] },
  rhombus: { ko: '마름모 (표시)', en: 'Rhombus (marks)', ends: ['N', 'S'] },
  arc: { ko: '둥근 꺾임 (막다른 길)', en: 'Round turn (dead end)', ends: ['W', 'S'] },
  ring: { ko: '원 (표시)', en: 'Ring (marks)', ends: ['N', 'S'] },
  ladder: { ko: '사다리 (표시)', en: 'Ladder (marks)', ends: ['W', 'E'] },
};
/** 레스큐 베이직 규정 타일 — 출발 · 조난자 방은 자리 고정, 나머지 열 장은 경기마다 무작위 */
export const RB_STRAIGHT: TileKind[] = ['hill', 'box', 'snake', 'rhombus', 'ring', 'ladder'];
export const RB_TURN: TileKind[] = ['hook', 'ladderc', 'hillc', 'arc'];
export const OBSTACLES: Record<Obstacle, { ko: string; en: string }> = {
  gate: { ko: '출입문 (첫 방만)', en: 'Gate (first room only)' },
  ramp: { ko: '언덕 (네모 타일만)', en: 'Ramp (box tile only)' },
  bumps: { ko: '과속방지턱', en: 'Speed bumps' },
};

const VEC: Record<Side, [number, number]> = { W: [-1, 0], E: [1, 0], N: [0, -1], S: [0, 1] };
const OPP: Record<Side, Side> = { W: 'E', E: 'W', N: 'S', S: 'N' };

/** 타일 안 좌표 → 놓인 방향의 타일 좌표 (거울 먼저, 그다음 시계 방향 90° × r) */
export function toTile(p: Place, u: number, v: number): [number, number] {
  let a = u - TILE / 2, b = v - TILE / 2;
  if (p.f) b = -b;
  for (let i = 0; i < (((p.r % 4) + 4) % 4); i++) [a, b] = [-b, a];
  return [a + TILE / 2, b + TILE / 2];
}
export function fromTile(p: Place, x: number, z: number): [number, number] {
  let a = x - TILE / 2, b = z - TILE / 2;
  for (let i = 0; i < (((p.r % 4) + 4) % 4); i++) [a, b] = [b, -a];
  if (p.f) b = -b;
  return [a + TILE / 2, b + TILE / 2];
}
export function sideOf(p: Place, s: Side): Side {
  let [a, b] = VEC[s];
  if (p.f) b = -b;
  for (let i = 0; i < (((p.r % 4) + 4) % 4); i++) [a, b] = [-b, a];
  return (Object.keys(VEC) as Side[]).find((k) => VEC[k][0] === a && VEC[k][1] === b)!;
}
export const endsOf = (p: Place): Side[] => KINDS[p.k].ends.map((s) => sideOf(p, s));

export const tileIndexAt = (c: Course, x: number, z: number): number => {
  const col = Math.floor(x / TILE), row = Math.floor(z / TILE);
  if (col < 0 || row < 0 || col >= c.cols || row >= c.rows) return -1;
  return row * c.cols + col;
};

/** 출발 타일에서 선이 이어진 차례 — 점수(방 통과)를 셀 때 씀 */
export function courseOrder(c: Course): number[] {
  const start = c.tiles.findIndex((t) => t?.k === 'start');
  if (start < 0) return [];
  const order = [start];
  let cur = start;
  let from: Side | null = null;
  for (let guard = 0; guard < c.tiles.length; guard++) {
    const t = c.tiles[cur]!;
    const out = endsOf(t).find((s) => s !== from);
    if (!out) break;
    const col = (cur % c.cols) + VEC[out][0], row = Math.floor(cur / c.cols) + VEC[out][1];
    if (col < 0 || row < 0 || col >= c.cols || row >= c.rows) break;
    const n = row * c.cols + col;
    const nt = c.tiles[n];
    if (!nt || order.includes(n) || !endsOf(nt).includes(OPP[out])) break;
    order.push(n);
    from = OPP[out];
    cur = n;
    if (nt.k === 'victim') break;
  }
  return order;
}

const origin = (c: Course, i: number) => [(i % c.cols) * TILE, Math.floor(i / c.cols) * TILE];

/** 타일 안 네모 → 세상 네모 */
function boxOf(c: Course, i: number, p: Place, u0: number, v0: number, u1: number, v1: number): Box {
  const [ox, oz] = origin(c, i);
  const [ax, az] = toTile(p, u0, v0), [bx, bz] = toTile(p, u1, v1);
  return { x0: ox + Math.min(ax, bx), z0: oz + Math.min(az, bz), x1: ox + Math.max(ax, bx), z1: oz + Math.max(az, bz) };
}

/** 장애물이 놓이는 타일 안 가로 자리 — 출입문은 들어오는 쪽 가까이, 나머지는 가운데 */
const obU = (p: Place, ob: Obstacle) => (ob === 'gate' ? (p.k === 'start' ? 46 : 14) : 30);

export interface Things {
  /** 출입문 기둥 */
  boxes: Box[];
  /** 페트병 기둥 */
  discs: Disc[];
  ramps: { i: number; p: Place }[];
  bumps: { i: number; p: Place }[];
  gates: { i: number; p: Place; u: number }[];
  /** discs 와 같은 차례 — 페트병이 놓인 방 */
  bottles: number[];
}
/** 언덕이 놓인 자리 — 언덕은 u 쪽으로 넘어가므로, 선이 위아래(N · S)인 네모 타일에서는 90° 돌림 */
export function rampPlace(p: Place): Place {
  return p.k === 'box' ? { ...p, r: (p.r + 1) % 4 } : p;
}
export function things(c: Course): Things {
  const o: Things = { boxes: [], discs: [], ramps: [], bumps: [], gates: [], bottles: [] };
  c.tiles.forEach((p, i) => {
    if (!p) return;
    const [ox, oz] = origin(c, i);
    if (p.k === 'square' || (p.k === 'box' && p.ob !== 'ramp')) {
      const [x, z] = toTile(p, 30, 30);
      o.discs.push({ x: ox + x, z: oz + z, r: 5, move: true });
      o.bottles.push(i);
    }
    // 네모 타일의 언덕 — 선 방향(위 → 아래)으로 넘어가게 90° 돌려 둠
    if (p.k === 'box' && p.ob === 'ramp') {
      o.ramps.push({ i, p: rampPlace(p) });
      return;
    }
    if (!p.ob || p.k === 'victim' || (p.ob === 'gate') !== (p.k === 'start')) return;
    const u = obU(p, p.ob);
    if (p.ob === 'gate') {
      // 기둥 3 × 3 cm 둘, 안쪽 사이 19 cm
      o.boxes.push(boxOf(c, i, p, u - 1.5, 30 - 12.5, u + 1.5, 30 - 9.5), boxOf(c, i, p, u - 1.5, 30 + 9.5, u + 1.5, 30 + 12.5));
      o.gates.push({ i, p, u });
    } else if (p.ob === 'bumps') o.bumps.push({ i, p });
    // 언덕은 네모 타일에만 — 다른 타일에 적힌 언덕(예전에 저장한 코스)은 놓지 않음
  });
  return o;
}

/** 바닥 높이(cm) — 언덕 높이 5 cm · 길이 28 cm · 폭 30 cm, 과속방지턱 0.8 cm */
export function heightAt(c: Course, t: Things, x: number, z: number): number {
  const i = tileIndexAt(c, x, z);
  if (i < 0) return 0;
  const [ox, oz] = origin(c, i);
  for (const r of t.ramps) {
    if (r.i !== i) continue;
    const [u, v] = fromTile(r.p, x - ox, z - oz);
    if (u > 16 && u < 44 && v > 15 && v < 45) return 5 * (1 - Math.abs(u - 30) / 14);
  }
  for (const b of t.bumps) {
    if (b.i !== i) continue;
    const [u, v] = fromTile(b.p, x - ox, z - oz);
    if (v > 15 && v < 45 && [20, 30, 40].some((w) => Math.abs(u - w) < 0.6)) return 0.8;
  }
  return 0;
}

/** 조난자 놓는 자리 — 노랑 · 파랑 · 빨강 구역의 10 cm 칸(주사위 x 1 ~ 6, y 1 ~ 6, 초록 빼고 27 곳) */
export function victimSpots(c: Course): { x: number; z: number; dice: [number, number] }[] {
  const i = c.tiles.findIndex((t) => t?.k === 'victim');
  if (i < 0) return [];
  const p = c.tiles[i]!;
  const [ox, oz] = origin(c, i);
  const out: { x: number; z: number; dice: [number, number] }[] = [];
  for (let dy = 1; dy <= 6; dy++) for (let dx = 1; dx <= 6; dx++) {
    if (dx <= 3 && dy >= 4) continue; // 초록 칸
    const [x, z] = toTile(p, (dx - 0.5) * 10, Math.min(53, TILE - (dy - 0.5) * 10));
    out.push({ x: ox + x, z: oz + z, dice: [dx, dy] });
  }
  return out;
}

/** 캔이 초록 칸에 반 넘게(가운데가) 들어갔는지 */
export function inGreen(c: Course, x: number, z: number): boolean {
  const i = tileIndexAt(c, x, z);
  const p = i >= 0 ? c.tiles[i] : null;
  if (!p || p.k !== 'victim') return false;
  const [ox, oz] = origin(c, i);
  const [u, v] = fromTile(p, x - ox, z - oz);
  return u > 0 && u < 30 && v > 0 && v < 30;
}

/** 선 이탈을 따지지 않는 방 — 장애물(페트병) · 언덕이 있는 방(규정 3.6.3), 선 끊김, 조난자 방 */
export function freeRoom(p: Place | null): boolean {
  return !p || p.k === 'square' || p.k === 'box' || p.k === 'gap' || p.k === 'victim';
}

/** 언덕 밖으로 떨어졌는지 — 언덕 길이 안에서 폭(30 cm) 밖 */
export function offRamp(c: Course, x: number, z: number): boolean {
  const i = tileIndexAt(c, x, z);
  const p = i >= 0 ? c.tiles[i] : null;
  if (!p || p.ob !== 'ramp' || p.k !== 'box') return false;
  const [ox, oz] = origin(c, i);
  const [u, v] = fromTile(rampPlace(p), x - ox, z - oz);
  return u > 18 && u < 42 && (v < 15 || v > 45);
}

export type Foul = 'line' | 'gate' | 'ramp' | 'out';

/** 경기 — 방 통과(차례대로, 선 이탈 없이) · 구조 · 시간. 재출발해도 지난 방 점수는 두 번 세지 않음 */
export class RescueMatch {
  order: number[];
  /** 성공적으로 통과한 방(order 의 차례) */
  passed = new Set<number>();
  /** 지금 있는 방(order 의 차례) · 이 방에서 반칙 없었는지 */
  cur = 0;
  clean = true;
  rescued = false;
  /** 구조하고 멈춰 경기가 끝남 */
  done = false;
  time = 0;
  restarts = 0;
  foul: Foul | null = null;
  foulAt: { x: number; z: number; room: number } | null = null;
  constructor(public course: Course) {
    this.order = courseOrder(course);
  }
  /** 재출발 — 출발 방부터 다시 */
  restart(): void {
    this.cur = 0;
    this.clean = true;
    this.foul = null;
  }
  /**
   * onLine: 두 바퀴 사이에 선이 있는지(이탈 판정), out: 바퀴가 경기장 밖
   * 반칙이면 그 반칙을 돌려줌(심판이 멈출 때 씀)
   */
  update(dt: number, x: number, z: number, onLine: boolean, out: boolean): Foul | null {
    if (this.done) return null;
    this.time += dt;
    const k = this.order.indexOf(tileIndexAt(this.course, x, z));
    if (k === this.cur + 1) {
      if (this.clean && this.cur >= 0) this.passed.add(this.cur);
      this.cur = k;
      this.clean = true;
    } else if (k !== this.cur) {
      this.clean = false;
    }
    const room = this.course.tiles[this.order[this.cur]] ?? null;
    let f: Foul | null = null;
    if (out) f = 'out';
    else if (offRamp(this.course, x, z)) f = 'ramp';
    else if (!onLine && !freeRoom(room) && this.cur < this.order.length - 1) f = 'line';
    if (f) {
      this.clean = false;
      this.foul = f;
      this.foulAt = { x, z, room: this.cur };
    }
    return f;
  }
  /** 출입문 기둥에 닿음 — 처음 자리부터 다시(규정 1.3.4) */
  gate(): void {
    this.clean = false;
    this.foul = 'gate';
  }
  /** 프로그램이 끝났을 때 — 캔이 초록 칸에 반 넘게 · 로봇이 마지막 방 안에 멈춤이면 구조 */
  end(x: number, z: number, can: { x: number; z: number }): void {
    const last = this.order[this.order.length - 1];
    if (this.course.tiles[last]?.k === 'victim' && tileIndexAt(this.course, x, z) === last && inGreen(this.course, can.x, can.z)) {
      this.rescued = true;
      this.done = true;
    }
  }
  get over(): boolean {
    return this.time >= MATCH_MS;
  }
  /** 방 하나 10점(페트병이 제 방 밖으로 나간 방은 빼고) */
  roomPoints(bottlesHome: (orderIdx: number) => boolean = () => true): number {
    let n = 0;
    for (const k of this.passed) if (bottlesHome(k)) n++;
    return n * 10;
  }
}

/** 이어질 쪽(들)에 맞게 타일 방향을 찾음 — 예: orient('curve', ['S', 'W']) */
export function orient(k: TileKind, sides: Side[], ob?: Obstacle): Place {
  for (const f of [false, true]) for (let r = 0; r < 4; r++) {
    const p: Place = { k, r, ...(f ? { f } : {}), ...(ob ? { ob } : {}) };
    const e = endsOf(p);
    if (e.length === sides.length && sides.every((s) => e.includes(s))) return p;
  }
  return { k, r: 0, ...(ob ? { ob } : {}) };
}
const P = (k: TileKind, sides: string, ob?: Obstacle): Place => orient(k, sides.split('') as Side[], ob);

const shuffle = <T>(a: T[]): T[] => {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [b[i], b[j]] = [b[j], b[i]];
  }
  return b;
};
/** 레스큐 베이직 12장 — 아래 왼쪽 출발에서 ㄹ 자로 올라가 위 오른쪽 조난자 방. 곧은 타일 여섯 · 꺾는 타일 넷은 자리와 방향(180°)을 무작위로 */
export function rbCourse(): Course {
  const st = shuffle(RB_STRAIGHT), tu = shuffle(RB_TURN);
  const S = (): Place => {
    const k = st.pop()!;
    // 네모 안에는 2 L 물통(피해 감) 또는 언덕(넘어감)
    const p = orient(k, ['W', 'E'], k === 'box' && Math.random() < 0.5 ? 'ramp' : undefined);
    return Math.random() < 0.5 ? { ...p, r: (p.r + 2) % 4 } : p;
  };
  const T_ = (sides: string): Place => orient(tu.pop()!, sides.split('') as Side[]);
  return { cols: 4, rows: 3, tiles: [
    T_('SE'), S(), S(), P('victim', 'W'),
    T_('NE'), S(), S(), T_('WS'),
    P('start', 'E', 'gate'), S(), S(), T_('WN'),
  ] };
}

/** 연습 코스 — 3 × 2 는 180 × 120 cm 매트와 같은 크기 */
export const COURSES: { id: string; ko: string; en: string; c: Course }[] = [
  {
    id: 'a', ko: '연습 코스 1 (3 × 2 타일)', en: 'Practice course 1 (3 × 2 tiles)',
    c: { cols: 3, rows: 2, tiles: [
      P('victim', 'E'), P('square', 'WE'), P('curve', 'WS'),
      P('start', 'E', 'gate'), P('zigzag', 'WE'), P('curve', 'WN'),
    ] },
  },
  {
    id: 'b', ko: '연습 코스 2 (4 × 3 타일)', en: 'Practice course 2 (4 × 3 tiles)',
    c: { cols: 4, rows: 3, tiles: [
      P('curve', 'ES'), P('diamond', 'WE'), P('circle', 'WE'), P('curve', 'WS'),
      P('deadend', 'NE'), P('square', 'WE'), P('victim', 'W'), P('box', 'NS', 'ramp'),
      P('start', 'E', 'gate'), P('straight', 'WE', 'bumps'), P('straight', 'WE'), P('curve', 'WN'),
    ] },
  },
  {
    // 레스큐 베이직 규정 — 타일 12장(4 × 3), 출발 · 조난자 방은 자리 고정, 나머지 열 장은 🏁 새 경기 때마다 무작위
    id: 'rb', ko: '레스큐 베이직 12장 (무작위 배치)', en: 'Rescue Basic 12 tiles (random layout)',
    c: rbCourse(),
  },
];

/** 타일 그림 — g 는 cm 단위로 맞춰 둔 붓, (ox, oz) 는 타일 왼쪽 위 */
export function drawTile(g: CanvasRenderingContext2D, p: Place, ox: number, oz: number, label: (ko: string, en: string) => string): void {
  g.save();
  g.translate(ox + TILE / 2, oz + TILE / 2);
  g.rotate((p.r * Math.PI) / 2);
  g.scale(1, p.f ? -1 : 1);
  g.translate(-TILE / 2, -TILE / 2);
  g.lineCap = 'butt';
  g.lineJoin = 'miter';
  const BLACK = '#111111', RED = '#dc2626', BLUE = '#2563eb';
  const pen = (col: string) => {
    g.strokeStyle = col;
    g.lineWidth = LINE;
  };
  const poly = (pts: number[][], col = BLACK) => {
    pen(col);
    g.beginPath();
    pts.forEach(([u, v], j) => (j ? g.lineTo(u, v) : g.moveTo(u, v)));
    g.stroke();
  };
  switch (p.k) {
    case 'start':
      g.strokeStyle = '#cbd5e1';
      g.lineWidth = 0.6;
      g.setLineDash([2, 1.5]);
      g.strokeRect(4, 14, 30, 32);
      g.setLineDash([]);
      g.fillStyle = '#94a3b8';
      g.font = 'bold 5px sans-serif';
      g.textAlign = 'center';
      g.fillText(label('출발', 'START'), 30, 9);
      poly([[12, 30], [60, 30]]);
      break;
    case 'straight':
      poly([[0, 30], [60, 30]]);
      break;
    case 'gap':
      poly([[0, 30], [22, 30]]);
      poly([[38, 30], [60, 30]]);
      break;
    case 'curve':
      pen(BLACK);
      g.beginPath();
      g.arc(0, 60, 30, -Math.PI / 2, 0);
      g.stroke();
      break;
    case 'sharp':
      poly([[0, 30], [30, 30], [30, 60]]);
      break;
    case 'zigzag':
      poly([[0, 30], [10, 30], [20, 18], [40, 42], [50, 30], [60, 30]]);
      break;
    case 'peak':
      poly([[0, 30], [15, 30], [30, 14], [45, 30], [60, 30]]);
      break;
    case 'square':
      poly([[0, 30], [15, 30]]);
      poly([[45, 30], [60, 30]]);
      pen(BLACK);
      g.strokeRect(15, 15, 30, 30);
      break;
    case 'diamond':
      // 갈림길 — 파랑 = 가야 할 길, 빨강 = 막다른 길(규정 1.2.4)
      poly([[0, 30], [14, 30]]);
      poly([[46, 30], [60, 30]]);
      poly([[14, 30], [30, 46], [46, 30]]);
      poly([[14, 30], [30, 14], [40, 24]]);
      poly([[36, 28], [44, 20]]);
      poly([[15, 29], [19, 25]], RED);
      poly([[15, 31], [19, 35]], BLUE);
      break;
    case 'circle':
      poly([[0, 30], [16, 30]]);
      poly([[44, 30], [60, 30]]);
      pen(BLACK);
      g.beginPath();
      g.arc(30, 30, 14, 0, Math.PI); // 아래 반원 — 가야 할 길
      g.stroke();
      g.beginPath();
      g.arc(30, 30, 14, Math.PI, Math.PI * 1.6); // 위 — 막다른 길
      g.stroke();
      {
        const a = Math.PI * 1.6;
        poly([[30 + 10 * Math.cos(a), 30 + 10 * Math.sin(a)], [30 + 18 * Math.cos(a), 30 + 18 * Math.sin(a)]]);
      }
      pen(RED);
      g.beginPath();
      g.arc(30, 30, 14, Math.PI * 1.03, Math.PI * 1.2);
      g.stroke();
      pen(BLUE);
      g.beginPath();
      g.arc(30, 30, 14, Math.PI * 0.8, Math.PI * 0.97);
      g.stroke();
      break;
    case 'deadend':
      poly([[0, 30], [30, 30], [30, 60]]);
      poly([[30, 30], [50, 30]]);
      poly([[50, 21], [50, 39]]);
      poly([[32, 30], [38, 30]], RED);
      poly([[30, 33], [30, 39]], BLUE);
      break;
    case 'hook':
      poly([[0, 30], [9, 30], [30, 10], [50, 30], [30, 50], [30, 60]]);
      poly([[21, 41], [34, 28]]); // 이어지지 않은 짧은 선
      break;
    case 'hillc':
      poly([[0, 30], [10, 30], [30, 10], [47, 27], [30, 44], [30, 60]]);
      break;
    case 'hill':
      poly([[0, 30], [10, 30], [30, 10], [50, 30], [60, 30]]);
      break;
    case 'box':
      // 규정 그림처럼 — 선과 만나는 위 · 아래 변은 굵게(양 끝이 조금 나옴), 양옆 변은 가늘게
      poly([[30, 0], [30, 15]]);
      poly([[30, 45], [30, 60]]);
      poly([[14, 15], [46, 15]]);
      poly([[14, 45], [46, 45]]);
      pen(BLACK);
      g.lineWidth = 0.6;
      g.beginPath();
      g.moveTo(15, 15);
      g.lineTo(15, 45);
      g.moveTo(45, 15);
      g.lineTo(45, 45);
      g.stroke();
      break;
    case 'snake':
      poly([[0, 30], [10, 30], [29, 11], [39, 21], [20, 40], [29, 49], [48, 30], [60, 30]]);
      break;
    case 'ladderc':
      poly([[0, 30], [8, 30], [17, 22], [29, 10], [42, 23]]); // 위 레일 — 막다른 길
      poly([[17, 22], [40, 45], [30, 55], [30, 60]]);
      poly([[40, 45], [46, 39]]);
      poly([[17, 22], [22, 17]], RED);
      poly([[17, 22], [22, 27]], BLUE);
      poly([[40, 45], [45, 40]], RED);
      poly([[40, 45], [35, 50]], BLUE);
      break;
    case 'rhombus':
      poly([[30, 0], [30, 10], [48, 29], [30, 48], [30, 60]]);
      poly([[30, 10], [19, 21]]);
      poly([[30, 48], [19, 37]]);
      poly([[30, 10], [25, 15]], RED);
      poly([[30, 10], [35, 15]], BLUE);
      poly([[30, 48], [25, 43]], RED);
      poly([[30, 48], [35, 43]], BLUE);
      break;
    case 'ring':
      poly([[30, 0], [30, 12]]);
      poly([[30, 48], [30, 60]]);
      pen(BLACK);
      g.beginPath();
      g.arc(30, 30, 18, -Math.PI / 2, Math.PI / 2); // 오른쪽 반원 — 가야 할 길
      g.stroke();
      g.beginPath();
      g.arc(30, 30, 18, Math.PI / 2, Math.PI * 0.88);
      g.stroke();
      g.beginPath();
      g.arc(30, 30, 18, Math.PI * 1.12, Math.PI * 1.5);
      g.stroke();
      pen(RED);
      g.beginPath();
      g.arc(30, 30, 18, Math.PI * 1.38, Math.PI * 1.5);
      g.stroke();
      g.beginPath();
      g.arc(30, 30, 18, Math.PI * 0.5, Math.PI * 0.62);
      g.stroke();
      pen(BLUE);
      g.beginPath();
      g.arc(30, 30, 18, Math.PI * 1.5, Math.PI * 1.62);
      g.stroke();
      g.beginPath();
      g.arc(30, 30, 18, Math.PI * 0.38, Math.PI * 0.5);
      g.stroke();
      break;
    case 'arc':
      poly([[0, 30], [9, 30], [15, 23], [22, 19], [30, 19], [37, 23], [41, 30], [40, 38], [34, 45], [30, 50], [30, 60]]);
      poly([[38, 22], [43, 17]], RED);
      poly([[43, 17], [45, 15]]);
      poly([[41, 11], [49, 19]]);
      break;
    case 'ladder':
      poly([[0, 30], [8, 30], [16, 22], [26, 12]]); // 위 레일 — 막다른 길
      poly([[16, 22], [38, 44], [52, 30], [60, 30]]);
      poly([[38, 44], [30, 52], [27, 49]]); // 아래 레일 — 막다른 길
      poly([[16, 22], [21, 17]], RED);
      poly([[16, 22], [21, 27]], BLUE);
      poly([[38, 44], [43, 39]], BLUE);
      poly([[38, 44], [33, 49]], RED);
      break;
    case 'victim':
      g.fillStyle = '#16a34a';
      g.fillRect(0, 0, 30, 30);
      g.fillStyle = '#dc2626';
      g.fillRect(30, 0, 30, 30);
      g.fillStyle = '#facc15';
      g.fillRect(0, 30, 30, 27.5);
      g.fillStyle = '#2563eb';
      g.fillRect(30, 30, 30, 27.5);
      g.fillStyle = BLACK;
      g.fillRect(0, 57.5, 60, 2.5);
      break;
  }
  g.restore();
}

/** 코스 전체 그림 — 흰 바닥 · 타일 이음 선 · 타일 · 언덕 · 과속방지턱 표시 */
export function drawCourse(g: CanvasRenderingContext2D, c: Course, label: (ko: string, en: string) => string): void {
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, c.cols * TILE, c.rows * TILE);
  g.strokeStyle = '#e2e8f0';
  g.lineWidth = 0.3;
  for (let i = 0; i <= c.cols; i++) {
    g.beginPath();
    g.moveTo(i * TILE, 0);
    g.lineTo(i * TILE, c.rows * TILE);
    g.stroke();
  }
  for (let j = 0; j <= c.rows; j++) {
    g.beginPath();
    g.moveTo(0, j * TILE);
    g.lineTo(c.cols * TILE, j * TILE);
    g.stroke();
  }
  c.tiles.forEach((p, i) => {
    if (p) drawTile(g, p, (i % c.cols) * TILE, Math.floor(i / c.cols) * TILE, label);
  });
}
