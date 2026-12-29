// 3D 로봇 · 매트 — 가상 브릭 아래에 열림. BrickLink Studio(.io) · LDraw(.ldr · .mpd) 모형을 받아
// 바퀴 두 개 로봇으로 매트 위를 움직이고, 컬러 · 초음파 · 자이로 · 터치 · 적외선 값을 매트에서 읽는다.
// 부품 모양은 LDraw.org 부품 라이브러리(CC BY 2.0)를 그때그때 받아 씀 — 저장소에는 넣지 않음.
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { LDrawLoader } from 'three/examples/jsm/loaders/LDrawLoader.js';
import { LDrawConditionalLineMaterial } from 'three/examples/jsm/materials/LDrawConditionalLineMaterial.js';
import { h } from '../ui/dom';
import { L } from '../i18n';
import { takeWorldMat, takeWorldRobot, type SensorKind, type WorldLink } from './virtual-brick';

/** 매트가 쓰는 '브릭' — EV3 가상 브릭이나 스파이크 가상 허브 */
export interface WorldHost {
  readonly isRunning: boolean;
  world: WorldLink | null;
  start(): void;
  stop(): void;
  sensorKinds(): SensorKind[];
  pixyFrame(src: HTMLCanvasElement | null): void;
  omvFrame(port: number, src: HTMLCanvasElement | null): void;
  screenText(): string;
  ledColor(): string;
  /** 바퀴 모터로 고를 수 있는 포트 수 (EV3 4 · 스파이크 6) */
  motorPorts?: number;
  /** 왼쪽 바퀴 모터가 거울처럼 달림 — 앞으로 갈 때 − 로 돎 (스파이크 짝 모터) */
  mirrorLeft?: boolean;
  /** 바퀴 포트를 따로 기억할 이름과 처음 값 (없으면 'ev3' · B · C) */
  hostKey?: string;
  defaultWheels?: [number, number];
}
import { modelText, flattenParts } from './io-file';
import { PRESETS, type PresetRobot } from './robots';
import { drive, sense, at, reflect, type Arena, type Box, type Disc, type DriveCfg, type Kind, type Mount, type Pose } from './drive';
import { COURSES, KINDS, rbCourse, OBSTACLES, TILE, CAN_R, CAN_H, MATCH_MS, drawCourse, things, heightAt, victimSpots, courseOrder, endsOf, toTile, RescueMatch, tileIndexAt, type Foul, type Course, type Place, type Things, type TileKind, type Obstacle, type Side } from './rescue';
import { makeMaze, mazeWalls, mazeStart, drawMaze, mazeRough, MazeMatch, MAZE_W, MAZE_D, WALL_H, type Maze } from './maze';
import { makeRMaze, rmazeWalls, rmazeStart, drawRMaze, drawVictim, victimLabel, RMazeMatch, RW, RD, RT as RMT, RWALL_H, RMATCH_MS, VIC_Y, rmazeH, stairEdges, OBST_H, STEP_L, STEP_H, type RMaze, type Kit } from './rmaze';
import { darkView, legoLine, legoRGB, traceLine, viewPoint, PW, PH, type LineSeen } from './pixyline';
import { makeLineCourse, drawLineCourse, poseAt, LineMatch, LW, LD, LT, LCOLS, LLINE, BLOCK_H, SEE_TILT, heightAt as lineH, tileH, setGrid, inZone, cellAt as lineCell, ZONE_WALL, TRI, TRI_H, BALL_R, inTri, type LCourse, type LFail } from './rline';
import { zoneWalls, triWall, zoneBlobs, legoBlocks, onSilver, type Ball } from './rzone';

const LDRAW = 'https://cdn.jsdelivr.net/gh/gkjohnson/ldraw-parts-library@master/complete/ldraw/';
// 매트 크기 — 레스큐 경기장은 코스 타일 수에 따라 바뀜
let MAT_W = 180;
let MAT_D = 120;
const PX = 10; // 매트 그림 1 cm = 10 px
const SENSOR_PART: Record<string, Kind> = {
  '95650.dat': 'color', '95652.dat': 'ultra', '95648.dat': 'touch', '99380.dat': 'gyro', '95654.dat': 'ir',
  // 스파이크 프라임 — 컬러 · 거리 · 힘 센서
  '37308c01.dat': 'color', '37308.dat': 'color', '37316c01.dat': 'ultra', '37316.dat': 'ultra', '37312c01.dat': 'touch', '37312.dat': 'touch',
};
/** 바퀴 모터(EV3 큰 모터 · 스파이크 큰 · 중간 모터) */
const MOTOR_PART = new Set(['95658.dat', '54696c01.dat', '54696.dat', '54675c01.dat', '54675.dat']);
/** 구동 바퀴(옴니휠 빼고) — 있으면 두 바퀴 가운데를 회전 중심, 두 바퀴 사이를 바퀴 사이로 */
const WHEEL_PART = new Set(['39367pb01.dat', '39367p01.dat', '39367.dat', '86652c01.dat', '56908c01.dat', '41897c01.dat']);
const DEFAULT_MOUNT: Record<Kind, Mount> = { color: { fwd: 8, side: 0 }, ultra: { fwd: 9, side: 0 }, touch: { fwd: 10, side: 0 }, gyro: { fwd: 0, side: 0 }, ir: { fwd: 9, side: 0 } };

type MatKind = 'line' | 'blank' | 'colors' | 'custom' | 'rescue' | 'maze' | 'rline' | 'rmaze';
interface Saved {
  mat: MatKind;
  /** 레스큐 코스 — 연습 코스 id 또는 'my'(내 코스) */
  course: string;
  walls: boolean;
  box: boolean;
  cfg: DriveCfg;
  start: Pose;
  flip: boolean;
  view: 'angle' | 'top' | 'follow';
  /** 레스큐 심판 — 선 이탈 · 출입문 접촉이면 멈춤 */
  judge: boolean;
  /** 요철(1 × 1 cm 막대) — 없음 · 선과 직각 · 45° 섞어서 */
  rough: 'none' | 'square' | 'mixed';
  /** 레스큐 라인 단계 — 1 선 · 교차로, 2 + 장애물 · 경사로 · 시소 · 과속방지턱(없으면 2) */
  lstage?: number;
  /** 바퀴 모터 포트 — 브릭 종류마다 따로 (ev3 · spike) */
  wheels?: Record<string, [number, number]>;
}
const START: Record<MatKind, Pose> = {
  line: { x: 70, z: 100, h: 0 },
  rmaze: { x: 15, z: 135, h: 0 },
  blank: { x: 30, z: 60, h: 0 },
  colors: { x: 20, z: 60, h: 0 },
  custom: { x: 30, z: 60, h: 0 },
  rescue: { x: 22, z: 90, h: 0 },
  maze: { x: 12.5, z: 87.5, h: 0 },
  rline: { x: 9, z: 105, h: 0 },
};

function loadSaved(): Saved {
  const d: Saved = { mat: 'line', course: 'rb', walls: true, box: false, cfg: { wheel: 5.6, track: 12, left: 1, right: 2, dir: 1, radius: 9 }, start: START.line, flip: false, view: 'angle', judge: true, rough: 'square' };
  try {
    const s = JSON.parse(localStorage.getItem('ev3.world') ?? 'null');
    if (s && typeof s === 'object') return { ...d, ...s, cfg: { ...d.cfg, ...s.cfg } };
  } catch {
    /* 처음 */
  }
  return d;
}

// 열 때마다 이어 씀(다시 실행해도 같은 모형 · 매트)
const st = {
  saved: loadSaved(),
  model: null as null | { name: string; text: string },
  customMat: null as HTMLCanvasElement | null,
  myCourse: null as Course | null,
  /** 메이즈 — 🏁 새 경기마다 새로 */
  maze: makeMaze() as Maze,
  /** 레스큐 메이즈 — 🏁 새 경기마다 새로 */
  rmaze: makeRMaze() as RMaze,
  /** 레스큐 라인 — 🏁 새 경기마다 새 코스 */
  rline: null as unknown as LCourse,
  /** 레스큐 라인 경기 — '매트에서 실행' 으로 화면을 다시 열어도 이어짐(진행 실패 · 시도 횟수) */
  lMatch: null as LineMatch | null,
  /** 구조 구역 공 — 경기와 함께 남음(매트 화면을 다시 열어도) */
  zBalls: null as Ball[] | null,
  lFail: null as LFail | null,
};
st.rline = makeLineCourse(st.saved.lstage ?? 2);
try {
  const c = JSON.parse(localStorage.getItem('ev3.world.course') ?? 'null');
  if (c && c.cols > 0 && c.rows > 0 && Array.isArray(c.tiles)) st.myCourse = c;
} catch {
  /* 없음 */
}
const saveCourse = () => {
  try {
    localStorage.setItem('ev3.world.course', JSON.stringify(st.myCourse));
  } catch {
    /* 꽉 참 */
  }
};
function curCourse(): Course {
  if (st.saved.course === 'my' && st.myCourse) return st.myCourse;
  return (COURSES.find((c) => c.id === st.saved.course) ?? COURSES[0]).c;
}
const HEAD: Record<Side, number> = { E: 0, S: Math.PI / 2, W: Math.PI, N: -Math.PI / 2 };
/** 레스큐 출발 자리 — 출발 타일 안, 선 쪽을 봄 */
function rescueStart(c: Course): Pose {
  const i = c.tiles.findIndex((t) => t?.k === 'start');
  if (i < 0) return { x: 30, z: 30, h: 0 };
  const p = c.tiles[i]!;
  const [x, z] = toTile(p, 18, 29.2); // 컬러 센서가 선의 왼쪽 가장자리에 오게
  return { x: (i % c.cols) * TILE + x, z: Math.floor(i / c.cols) * TILE + z, h: HEAD[endsOf(p)[0]] };
}
const startFor = (k: MatKind): Pose => (k === 'rescue' ? rescueStart(curCourse()) : k === 'maze' ? mazeStart(st.maze) : k === 'rmaze' ? rmazeStart(st.rmaze) : k === 'rline' ? poseAt(st.rline, 0) : { ...START[k] });
try {
  const m = JSON.parse(localStorage.getItem('ev3.world.model') ?? 'null');
  if (m?.text) st.model = m;
} catch {
  /* 없음 */
}
const save = () => {
  try {
    localStorage.setItem('ev3.world', JSON.stringify(st.saved));
  } catch {
    /* 꽉 참 */
  }
};

// ── 매트 그림 ─────────────────────────────
function drawMat(kind: MatKind): HTMLCanvasElement {
  if (kind === 'rescue') {
    const cr = curCourse();
    MAT_W = cr.cols * TILE;
    MAT_D = cr.rows * TILE;
  } else if (kind === 'maze') {
    MAT_W = MAZE_W;
    MAT_D = MAZE_D;
  } else if (kind === 'rline') {
    MAT_W = LW;
    MAT_D = LD;
  } else if (kind === 'rmaze') {
    MAT_W = RW;
    MAT_D = RD;
  } else {
    MAT_W = 180;
    MAT_D = 120;
  }
  if (kind === 'custom' && st.customMat) return st.customMat;
  const c = document.createElement('canvas');
  c.width = MAT_W * PX;
  c.height = MAT_D * PX;
  const g = c.getContext('2d')!;
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, c.width, c.height);
  if (kind === 'rescue') {
    g.scale(PX, PX);
    drawCourse(g, curCourse(), L);
    return c;
  }
  if (kind === 'maze') {
    g.scale(PX, PX);
    drawMaze(g, st.maze, L);
    return c;
  }
  if (kind === 'rmaze') {
    g.scale(PX, PX);
    drawRMaze(g, st.rmaze, L);
    return c;
  }
  if (kind === 'rline') {
    g.scale(PX, PX);
    drawLineCourse(g, st.rline, L);
    return c;
  }
  g.strokeStyle = '#e5e7eb';
  g.lineWidth = 2;
  for (let x = 0; x <= MAT_W; x += 10) {
    g.beginPath();
    g.moveTo(x * PX, 0);
    g.lineTo(x * PX, c.height);
    g.stroke();
  }
  for (let z = 0; z <= MAT_D; z += 10) {
    g.beginPath();
    g.moveTo(0, z * PX);
    g.lineTo(c.width, z * PX);
    g.stroke();
  }
  if (kind === 'line') {
    g.strokeStyle = '#111111';
    g.lineWidth = 2.2 * PX;
    g.beginPath();
    g.ellipse(90 * PX, 60 * PX, 62 * PX, 40 * PX, 0, 0, Math.PI * 2);
    g.stroke();
    g.fillStyle = '#16a34a';
    g.fillRect(118 * PX, 15 * PX, 8 * PX, 10 * PX);
    g.fillStyle = '#dc2626';
    g.fillRect(55 * PX, 95 * PX, 8 * PX, 10 * PX);
  } else if (kind === 'colors') {
    g.strokeStyle = '#111111';
    g.lineWidth = 2 * PX;
    g.strokeRect(6 * PX, 6 * PX, (MAT_W - 12) * PX, (MAT_D - 12) * PX);
    const cs = ['#dc2626', '#16a34a', '#2563eb', '#facc15', '#111111'];
    cs.forEach((col, i) => {
      g.fillStyle = col;
      g.fillRect((40 + i * 26) * PX, 50 * PX, 20 * PX, 20 * PX);
    });
  }
  if (kind === 'custom') {
    g.fillStyle = '#6b7280';
    g.font = `${6 * PX}px sans-serif`;
    g.textAlign = 'center';
    g.fillText(L('그림을 넣어 주세요', 'Load a picture'), c.width / 2, c.height / 2);
  }
  return c;
}

function sampler(c: HTMLCanvasElement): Arena['color'] {
  const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
  const sx = c.width / MAT_W, sz = c.height / MAT_D;
  return (x, z) => {
    if (x < 0 || z < 0 || x >= MAT_W || z >= MAT_D) return null;
    // 센서 빛 자리 ≈ 지름 1 cm — 가운데와 둘레 네 점 평균
    let r = 0, gg = 0, b = 0;
    for (const [ox, oz] of [[0, 0], [0.4, 0], [-0.4, 0], [0, 0.4], [0, -0.4]]) {
      const px = Math.min(c.width - 1, Math.max(0, Math.floor((x + ox) * sx)));
      const pz = Math.min(c.height - 1, Math.max(0, Math.floor((z + oz) * sz)));
      const i = (pz * c.width + px) * 4;
      r += d[i];
      gg += d[i + 1];
      b += d[i + 2];
    }
    return [r / 5, gg / 5, b / 5];
  };
}

// ── 로봇 모양 ─────────────────────────────
interface Robot {
  obj: THREE.Object3D;
  /** 종류마다 모형 안 센서 자리(왼쪽부터) */
  mounts: Partial<Record<Kind, Mount[]>>;
  track: number;
  radius: number;
  name: string;
  /** 센서 종류로 만든 기본 로봇(불러온 모형 아님) */
  basic?: boolean;
  /** 미리 만든 로봇(robots.ts)의 이름 */
  preset?: string;
  wheel?: number;
  /** 불러온 모형에 모터가 셋 넘게 있음 = 자기 집게 · 우리가 있음 → 기본 집게발을 그리지 않음 */
  ownGrip?: boolean;
  /** 집게 모터 각도로 모형의 집게 · 우리를 움직임 — 있으면 기본 집게발은 안 그림 */
  grip?: (deg: number) => void;
  /** 잡은 캔 가운데가 로봇 가운데에서 앞으로 몇 cm(없으면 몸 반지름 + 캔 반지름) */
  hold?: number;
}
const PRESET_KEY = 'cb.world.preset';
function presetRobot(p: PresetRobot): Robot {
  return { obj: p.obj, mounts: p.mounts, track: p.track, radius: p.radius, name: L(p.ko, p.en), preset: p.id, wheel: p.wheel, grip: p.grip, hold: p.hold };
}

function basicRobot(kinds: SensorKind[]): Robot {
  const g = new THREE.Group();
  const mat = (c: number) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.6 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(13, 7, 10), mat(0xe5e7eb));
  body.position.set(-1, 6.5, 0);
  const screen = new THREE.Mesh(new THREE.BoxGeometry(5, 0.3, 4), mat(0x9ca3af));
  screen.position.set(-1, 10.1, 0);
  g.add(body, screen);
  for (const side of [-1, 1]) {
    const w = new THREE.Mesh(new THREE.CylinderGeometry(2.8, 2.8, 2.4, 28), mat(0x111827));
    w.rotation.x = Math.PI / 2;
    w.position.set(0, 2.8, side * 6.6);
    g.add(w);
  }
  const caster = new THREE.Mesh(new THREE.SphereGeometry(1.2, 16, 12), mat(0x6b7280));
  caster.position.set(-6.5, 1.2, 0);
  g.add(caster);
  const mounts: Robot['mounts'] = {};
  const used = new Set<Kind>();
  for (const k of kinds) {
    if (k === 'none' || k === 'pixy' || k === 'openmv' || used.has(k)) continue;
    used.add(k);
    // 같은 센서가 여럿이면(레스큐처럼 컬러 둘) 앞에 나란히 — 5 cm 간격, 낮은 포트가 왼쪽
    const n = k === 'gyro' ? 1 : kinds.filter((x) => x === k).length;
    mounts[k] = [];
    // 초음파가 둘이면 앞 · 오른쪽, 셋이면 왼쪽 · 앞 · 오른쪽(낮은 포트부터) — 미로에서 벽 따라가기
    const ULTRA: Record<number, Mount[]> = {
      2: [{ fwd: 9, side: 0, a: 0 }, { fwd: 1, side: 5, a: 90 }],
      3: [{ fwd: 1, side: -5, a: -90 }, { fwd: 9, side: 0, a: 0 }, { fwd: 1, side: 5, a: 90 }],
    };
    for (let i = 0; i < n; i++) {
      const m = k === 'ultra' && ULTRA[n] ? ULTRA[n][i] : { ...DEFAULT_MOUNT[k], side: (i - (n - 1) / 2) * 5 };
      mounts[k]!.push(m);
      if (k === 'gyro') continue;
      const s = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.4, 2.4), mat(k === 'color' ? 0xdc2626 : k === 'ultra' ? 0x0ea5e9 : 0xf59e0b));
      s.position.set(m.fwd - 1, k === 'color' ? 1.8 : 5, m.side);
      g.add(s);
    }
  }
  return { obj: g, mounts, track: 13.2, radius: 8, name: L('기본 로봇', 'Basic robot'), basic: true };
}

/** LDraw 모형 받기 — 없는 부품이 있으면 그 줄을 빼고 다시 */
async function loadLDraw(text: string, progress: (n: number) => void): Promise<{ group: THREE.Group; missing: string[] }> {
  const missing: string[] = [];
  let n = 0;
  const manager = new THREE.LoadingManager();
  manager.onProgress = () => progress(++n);
  const loader = new LDrawLoader(manager);
  loader.setConditionalLineMaterial(LDrawConditionalLineMaterial);
  loader.setPartsLibraryPath(LDRAW);
  await loader.preloadMaterials(LDRAW + 'LDConfig.ldr');
  for (let tries = 0; tries < 30; tries++) {
    try {
      const group = await new Promise<THREE.Group>((res, rej) => loader.parse(text, res, rej));
      return { group, missing };
    } catch (err) {
      const m = /Subobject "([^"]+)"/.exec(String((err as Error)?.message ?? err));
      if (!m) throw err;
      const f = m[1].replace(/^.*\//, '').toLowerCase();
      missing.push(f);
      text = text.split(/\r?\n/).filter((l) => !(l.trim().startsWith('1 ') && l.trim().toLowerCase().endsWith(f))).join('\n');
    }
  }
  throw new Error(L('없는 부품이 너무 많아요', 'Too many parts are missing'));
}

/** LDraw 모형 → 로봇 — 앞 = +x, 오른쪽 = +z, 바닥 y = 0, 큰 모터 두 개 가운데가 돌아가는 중심 */
function ldrawRobot(group: THREE.Group, text: string, name: string, flip: boolean): Robot {
  const parts = flattenParts(text).map((p) => ({ ...p, v: new THREE.Vector3(p.pos[0], -p.pos[1], -p.pos[2]).multiplyScalar(0.04) }));
  group.rotation.x = Math.PI;
  group.scale.setScalar(0.04);
  const holder = new THREE.Group();
  holder.add(group);
  holder.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(holder);
  const motors = parts.filter((p) => MOTOR_PART.has(p.file));
  const wheels = parts.filter((p) => WHEEL_PART.has(p.file));
  let axle: 'x' | 'z' = 'z';
  const c = box.getCenter(new THREE.Vector3());
  let wheelGap = 0;
  if (wheels.length === 2) {
    const a = wheels[0].v, b = wheels[1].v;
    axle = Math.abs(a.x - b.x) > Math.abs(a.z - b.z) ? 'x' : 'z';
    c.x = (a.x + b.x) / 2;
    c.z = (a.z + b.z) / 2;
    wheelGap = Math.round(Math.abs(axle === 'x' ? a.x - b.x : a.z - b.z) * 10) / 10;
  } else if (motors.length >= 2) {
    const a = motors[0].v, b = motors[1].v;
    axle = Math.abs(a.x - b.x) > Math.abs(a.z - b.z) ? 'x' : 'z';
    c.x = (a.x + b.x) / 2;
    c.z = (a.z + b.z) / 2;
  }
  const F = axle === 'z' ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1);
  const sens = parts.filter((p) => SENSOR_PART[p.file] && SENSOR_PART[p.file] !== 'gyro');
  const lean = sens.reduce((s, p) => s + p.v.clone().sub(c).dot(F), 0);
  if (lean < 0) F.negate();
  if (flip) F.negate();
  const up = new THREE.Vector3(0, 1, 0);
  const Rv = new THREE.Vector3().crossVectors(F, up);
  // 모형 좌표 → 로봇 좌표
  const basis = new THREE.Matrix4().makeBasis(F, up, Rv).transpose();
  const align = new THREE.Group();
  align.add(holder);
  holder.position.copy(c).negate();
  align.quaternion.setFromRotationMatrix(basis);
  const root = new THREE.Group();
  root.add(align);
  root.updateMatrixWorld(true);
  const rb = new THREE.Box3().setFromObject(root);
  align.position.y = -rb.min.y;
  const mounts: Robot['mounts'] = {};
  for (const p of parts) {
    const k = SENSOR_PART[p.file];
    if (!k) continue;
    const d = p.v.clone().sub(c);
    (mounts[k] ??= []).push({ fwd: d.dot(F), side: d.dot(Rv) });
  }
  for (const k of Object.keys(mounts) as Kind[]) mounts[k]!.sort((a, b) => a.side - b.side);
  const width = Math.max(4, rb.max.z - rb.min.z);
  // 부딪힘 반지름 = 몸 폭의 절반(출입문 19 cm 를 지날 수 있게)
  const radius = Math.max(4, Math.min(30, width / 2));
  const track = wheelGap >= 4 ? wheelGap : Math.max(6, Math.min(30, Math.round((width - 2.5) * 10) / 10));
  return { obj: root, mounts, track, radius, name, ownGrip: motors.length >= 3 };
}

/** 위에서 본 로봇 그림(2D 보기) — 삼각형을 아래에서 위 순서로 칠함, 1 cm = 10 px */
function topSprite(obj: THREE.Object3D): { c: HTMLCanvasElement; x0: number; z0: number } {
  obj.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(obj.matrixWorld).invert();
  const tris: { y: number; pts: number[]; col: string }[] = [];
  const v = new THREE.Vector3();
  obj.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.geometry) return;
    const pos = m.geometry.getAttribute('position');
    if (!pos) return;
    const mat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.MeshStandardMaterial;
    const col = '#' + (mat?.color?.getHexString?.() ?? '888888');
    const mw = new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld);
    const idx = m.geometry.getIndex();
    const n = idx ? idx.count : pos.count;
    for (let i = 0; i + 2 < n; i += 3) {
      const pts: number[] = [];
      let y = 0;
      for (let j = 0; j < 3; j++) {
        v.fromBufferAttribute(pos, idx ? idx.getX(i + j) : i + j).applyMatrix4(mw);
        pts.push(v.x, v.z);
        y += v.y;
      }
      tris.push({ y, pts, col });
    }
  });
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const t of tris) for (let i = 0; i < 6; i += 2) {
    x0 = Math.min(x0, t.pts[i]); x1 = Math.max(x1, t.pts[i]);
    z0 = Math.min(z0, t.pts[i + 1]); z1 = Math.max(z1, t.pts[i + 1]);
  }
  const c = document.createElement('canvas');
  if (!tris.length) return { c, x0: 0, z0: 0 };
  c.width = Math.max(1, Math.ceil((x1 - x0) * 10));
  c.height = Math.max(1, Math.ceil((z1 - z0) * 10));
  const g = c.getContext('2d')!;
  g.scale(10, 10);
  g.translate(-x0, -z0);
  g.lineWidth = 0.05;
  tris.sort((a, b) => a.y - b.y);
  for (const t of tris) {
    g.fillStyle = g.strokeStyle = t.col;
    g.beginPath();
    g.moveTo(t.pts[0], t.pts[1]);
    g.lineTo(t.pts[2], t.pts[3]);
    g.lineTo(t.pts[4], t.pts[5]);
    g.closePath();
    g.fill();
    g.stroke();
  }
  return { c, x0, z0 };
}

// ── 화면 ─────────────────────────────
export function mountWorld(box: HTMLElement, vb: WorldHost, close: () => void): void {
  const S = st.saved;
  // 바퀴 포트는 브릭 종류마다 따로 기억 (EV3 B · C, 스파이크 A · B)
  const hk = vb.hostKey ?? 'ev3';
  const wh = (S.wheels ??= {});
  if (!wh.ev3 && hk !== 'ev3') wh.ev3 = [S.cfg.left, S.cfg.right];
  const myW = wh[hk] ?? (hk === 'ev3' ? [S.cfg.left, S.cfg.right] : vb.defaultWheels ?? [0, 1]);
  S.cfg.left = myW[0];
  S.cfg.right = myW[1];
  const keepWheels = () => (wh[hk] = [S.cfg.left, S.cfg.right]);
  // 프로그램이 매트를 골랐으면(샘플 맨 위 주석) 그 매트 · 처음 자리로
  const want = takeWorldMat();
  if (want && want in START && want !== 'custom') {
    S.mat = want as MatKind;
    S.start = startFor(S.mat);
  }
  const wrap = h('div', { class: 'rw-view' });
  const info = h('p', { class: 'rw-info muted' });
  const note = h('p', { class: 'rw-note muted' });

  // 그래픽 카드(WebGL)를 못 쓰는 컴퓨터는 위에서 본 2D 그림으로
  let renderer: THREE.WebGLRenderer | null = null;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  } catch {
    renderer = null;
  }
  const flat = renderer ? null : h('canvas', { class: 'rw-flat' }) as HTMLCanvasElement;
  const surface = renderer ? renderer.domElement : flat!;
  wrap.append(surface);
  // Pixy2 카메라 화면 — 선 추적(검은 칸 · 벡터) 또는 구조 구역 물체 신호(네모), Pixy 를 달았을 때만
  const pixyCv = h('canvas', { class: 'rw-pixy', width: '256', height: '200', title: L('Pixy2 카메라가 보는 것 — 누르면 다른 구석으로', 'What the Pixy2 camera sees — click to move it to another corner') }) as HTMLCanvasElement;
  pixyCv.hidden = true;
  // 누르면 다른 구석으로(가리는 곳을 비켜 보게) — 기억함
  const PIXY_AT = ['bl', 'br', 'tr', 'tl'];
  let pixyAt = Math.max(0, PIXY_AT.indexOf(localStorage.getItem('ev3.pixyAt') ?? ''));
  const pixyPlace = () => (pixyCv.dataset.at = PIXY_AT[pixyAt]);
  pixyPlace();
  pixyCv.addEventListener('click', () => {
    pixyAt = (pixyAt + 1) % PIXY_AT.length;
    pixyPlace();
    try {
      localStorage.setItem('ev3.pixyAt', PIXY_AT[pixyAt]);
    } catch {
      /* 저장 못 해도 됨 */
    }
  });
  wrap.append(pixyCv);
  // OpenMV 카메라 화면(레스큐 메이즈) — 오른쪽 · 왼쪽 벽을 보는 카메라가 보는 것, 피해자를 찾으면 네모
  const omvCv = h('canvas', { class: 'rw-pixy rw-omv', width: '256', height: '192', title: L('OpenMV 카메라가 보는 것 — 누르면 다른 구석으로', 'What the OpenMV camera sees — click to move it to another corner') }) as HTMLCanvasElement;
  omvCv.hidden = true;
  let omvAt = Math.max(0, PIXY_AT.indexOf(localStorage.getItem('ev3.omvAt') ?? 'br'));
  const omvPlace = () => (omvCv.dataset.at = PIXY_AT[omvAt]);
  omvPlace();
  omvCv.addEventListener('click', () => {
    omvAt = (omvAt + 1) % PIXY_AT.length;
    omvPlace();
    try {
      localStorage.setItem('ev3.omvAt', PIXY_AT[omvAt]);
    } catch {
      /* 저장 못 해도 됨 */
    }
  });
  wrap.append(omvCv);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xeef2f7);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8899aa, 1.6));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  sun.position.set(60, 160, 90);
  scene.add(sun);
  const cam = new THREE.PerspectiveCamera(45, 1.6, 1, 3000);
  const ctl = new OrbitControls(cam, surface);
  ctl.target.set(MAT_W / 2, 0, MAT_D / 2);
  ctl.maxPolarAngle = Math.PI / 2 - 0.05;

  // 매트 · 벽 · 상자
  let matCanvas = drawMat(S.mat);
  const tex = new THREE.CanvasTexture(matCanvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const matMesh = new THREE.Mesh(new THREE.PlaneGeometry(MAT_W, MAT_D), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95 }));
  matMesh.rotation.x = -Math.PI / 2;
  matMesh.position.set(MAT_W / 2, 0, MAT_D / 2);
  scene.add(matMesh);
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xc8a97e, roughness: 0.8 });
  const walls = new THREE.Group();
  const buildWalls = () => {
    walls.clear();
    for (const [x, z, w, d] of [[MAT_W / 2, -1, MAT_W + 4, 2], [MAT_W / 2, MAT_D + 1, MAT_W + 4, 2], [-1, MAT_D / 2, 2, MAT_D], [MAT_W + 1, MAT_D / 2, 2, MAT_D]]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, 8, d), wallMat);
      m.position.set(x, 4, z);
      walls.add(m);
    }
  };
  buildWalls();
  scene.add(walls);
  const OBST: Box = { x0: 140, z0: 50, x1: 160, z1: 70 };
  const obst = new THREE.Mesh(new THREE.BoxGeometry(20, 14, 20), new THREE.MeshStandardMaterial({ color: 0x8b5cf6, roughness: 0.7 }));
  obst.position.set(150, 7, 60);
  scene.add(obst);

  // ── 레스큐 경기장 — 장애물 · 조난자 캔 · 경기 ──
  const rq = new THREE.Group();
  scene.add(rq);
  const can: Disc = { x: 0, z: 0, r: CAN_R, move: true };
  let dice: [number, number] = [1, 2];
  const canMesh = new THREE.Mesh(new THREE.CylinderGeometry(CAN_R, CAN_R, CAN_H, 24), new THREE.MeshStandardMaterial({ color: 0xd4d4d8, metalness: 0.85, roughness: 0.25 }));
  canMesh.position.y = 6;
  let T: Things = things(curCourse());
  let match: RescueMatch | null = null;
  const rescue = () => S.mat === 'rescue';
  const maze = () => S.mat === 'maze';
  let mzMatch: MazeMatch | null = null;
  let mzBoxes: Box[] = [];
  const rline = () => S.mat === 'rline';
  /** 레스큐 메이즈 */
  const rmaze = () => S.mat === 'rmaze';
  let rmMatch: RMazeMatch | null = null;
  /** 구조 키트를 내는 모터(바퀴 아닌 첫 모터)가 돈 각 — 90° 마다 키트 하나 */
  let kitDeg = 0;
  let lMatch: LineMatch | null = null;
  /** 레스큐 라인 진행 실패 — 심판이 멈추고, 다시 실행하면 체크포인트부터 */
  let lFail: LFail | null = null;
  /** Pixy2 선 추적 — 지난번 꼬리 x(같은 선을 이어 잡게) · 마지막으로 본 것(그림에 표시) */
  let pixyX = (PW - 1) / 2;
  let pixySeen: LineSeen | null = null;
  /** 주사위로 조난자 자리 — keepX 면 x 는 그대로 y 만 바꿈(재출발, 규정 1.7.3) */
  // 집게 — 바퀴 아닌 첫 모터(보통 A). + 로 60° 넘게 돌면 닫혀 바로 앞 캔을 잡고, 30° 아래로 돌아오면 놓음
  let gripDeg = 0;
  /** 레스큐 라인 구조 구역 — 둘째 바퀴 아닌 모터(보통 D)가 집게 팔을 앞 바닥(0°)에서 위 뒤쪽으로 돌림.
   *  100° 넘게 올린 채 집게를 열면 공이 로봇 위 바구니에 담기고, 170° 넘게 올리면 팔이 바구니를 밀어 뒤로 쏟음 */
  let liftDeg = 0;
  const liftPort = () => [0, 1, 2, 3].filter((i) => i !== S.cfg.left && i !== S.cfg.right)[1] ?? 3;
  const ARM_BASKET = 100, ARM_DUMP = 170, BASKET_N = 3;
  /** 바구니에 담긴 공(번호) */
  let basket: number[] = [];
  let held = false;
  const gripPort = () => [0, 1, 2, 3].find((i) => i !== S.cfg.left && i !== S.cfg.right) ?? 0;
  // 레스큐 라인 3단계 — 구조 구역의 조난자 공 · 대피 지점 빗변 · 구역 벽, 집게가 잡은 공(없으면 −1)
  let balls: Ball[] = [];
  let triDiscs: Disc[] = [];
  let zBoxes: Box[] = [];
  let heldBall = -1;
  const zn = () => (S.mat === 'rline' ? st.rline.zone : undefined);
  /** 마지막으로 놓은 공의 결과(채점판에 잠깐) */
  let zNote = '';
  const setupZone = () => {
    const z = zn();
    heldBall = -1;
    basket = [];
    zNote = '';
    balls = z ? z.victims.map((v) => ({ x: v.x, z: v.z, r: BALL_R, move: true, dead: v.dead })) : [];
    st.zBalls = balls;
    triDiscs = z ? [...triWall(z.green), ...triWall(z.red)] : [];
    zBoxes = z ? zoneWalls(z) : [];
  };
  const carryBall = () => {
    const b = balls[heldBall];
    if (!b) return;
    const [f] = armAt(robot.radius + BALL_R + 0.5, BALL_R);
    const q = at(pose, { fwd: f, side: 0 });
    b.x = q.x;
    b.z = q.z;
  };
  /** 바구니 안 공 자리 — 바구니 칸마다 */
  const basketAt = (k: number) => at(pose, { fwd: basketF(), side: (k - 1) * 3 });
  const carryBasket = () =>
    basket.forEach((i, k) => {
      const q = basketAt(k);
      balls[i]!.x = q.x;
      balls[i]!.z = q.z;
    });
  /** 공이 (x, z) 에 떨어짐 — high(빗변 벽 6 cm 보다 높은 데서)이고 대피 지점(삼각형) 안이면 구조 */
  const dropAt = (i: number, x: number, z: number, high: boolean) => {
    const b = balls[i], zz = zn();
    if (!b || !zz) return;
    b.top = false;
    // 구역 벽 · 경기장 밖이면 로봇 쪽으로 튕겨 들어옴
    if (zBoxes.some((w) => x > w.x0 - BALL_R && x < w.x1 + BALL_R && z > w.z0 - BALL_R && z < w.z1 + BALL_R)) {
      const q = at(pose, { fwd: 0, side: 0 });
      x = (x + q.x) / 2;
      z = (z + q.z) / 2;
    }
    b.x = x;
    b.z = z;
    const red = !high ? null : inTri(zz.red, x, z) ? true : inTri(zz.green, x, z) ? false : null;
    if (red !== null) {
      b.saved = red ? 'r' : 'g';
      const r = lMatch ? lMatch.evacuate(b.dead, red) : 'wrong';
      zNote = r === 'ok' ? L('✅ 구조 성공', '✅ Rescued') : r === 'early' ? L('⚠️ 죽은 조난자는 살아 있는 조난자 둘 다음에(배율 없음)', '⚠️ The dead victim counts only after both live victims (no multiplier)') : L('❌ 다른 색 대피 지점(점수 없음)', '❌ Wrong evacuation point (no points)');
    } else zNote = high ? L('공이 대피 지점 밖에 떨어졌어요', 'The ball fell outside the evacuation point') : L('공을 바닥에 내려놓았어요', 'The ball was put down on the floor');
  };
  /** 집게를 엶 — 팔이 바구니 위면 바구니에, 아니면 그 자리에 떨어짐(팔을 들어 벽 너머에서 놓아도 구조) */
  const releaseBall = () => {
    const i = heldBall;
    heldBall = -1;
    const b = balls[i];
    if (!b) return;
    if (liftDeg >= ARM_BASKET && liftDeg < ARM_DUMP && basket.length < BASKET_N) {
      b.top = true;
      basket.push(i);
      carryBasket();
      zNote = L(`🧺 바구니에 담음 (${basket.length}/${BASKET_N})`, `🧺 Into the basket (${basket.length}/${BASKET_N})`);
    } else {
      const [, y] = armAt(robot.radius + BALL_R + 0.5, BALL_R);
      dropAt(i, b.x, b.z, y - BALL_R > TRI_H);
    }
    syncArena();
  };
  /** 바구니를 뒤로 쏟음 — 살아 있는 조난자부터, 로봇 뒤 바로 너머에 떨어짐(바구니는 빗변 벽보다 높음) */
  const dumpBasket = () => {
    if (!basket.length) return;
    const list = [...basket].sort((a, b) => Number(balls[a]!.dead) - Number(balls[b]!.dead));
    basket = [];
    // 기운 바구니에서 굴러 로봇 뒤 5 ~ 9 cm 에 차례로 떨어짐
    const back = bodyOf().f0 - BALL_R - 3;
    list.forEach((i, k) => {
      const q = at(pose, { fwd: back - k * 2, side: 0 });
      dropAt(i, q.x, q.z, true);
    });
    syncArena();
  };
  const holdCan = (on: boolean) => {
    held = on;
    // 잡은 캔은 로봇의 일부 — 밀기 · 초음파에서 뺌
    arena.discs = rescue() ? [...T.discs, ...(on ? [] : [can])] : [];
  };
  const carry = () => {
    const f = robot.hold ?? robot.radius + CAN_R + 0.5;
    const q = at(pose, { fwd: f, side: 0 });
    can.x = Math.max(CAN_R, Math.min(MAT_W - CAN_R, q.x));
    can.z = Math.max(CAN_R, Math.min(MAT_D - CAN_R, q.z));
  };
  const placeCan = (keepX = false) => {
    let spots = victimSpots(curCourse());
    if (keepX) {
      const same = spots.filter((q) => q.dice[0] === dice[0] && q.dice[1] !== dice[1]);
      if (same.length) spots = same;
    }
    if (!spots.length) {
      can.x = can.z = -100;
      return;
    }
    const s = spots[Math.floor(Math.random() * spots.length)];
    can.x = s.x;
    can.z = s.z;
    dice = s.dice;
  };
  let bottleMeshes: THREE.Mesh[] = [];
  // 요철 — 경기마다 선 위 아무 자리에 1 × 1 cm 막대(길이 16 cm), 선과 직각 또는 45°
  type Rough = { x0: number; z0: number; x1: number; z1: number };
  let rough: Rough[] = [];
  const ROUGH_KINDS: TileKind[] = ['straight', 'curve', 'sharp', 'zigzag', 'peak', 'gap', 'hook', 'ladderc', 'hillc', 'hill', 'snake', 'rhombus', 'arc', 'ring', 'ladder'];
  const makeRough = () => {
    rough = [];
    justOver[0] = justOver[1] = null;
    if (rmaze()) {
      // 과속방지턱 · 계단 턱 · 잔해(이쑤시개)
      rough = [...st.rmaze.bumps.map((b) => ({ x0: b.x0, z0: b.z0, x1: b.x1, z1: b.z1 })), ...stairEdges(st.rmaze), ...(st.rmaze.debris ?? [])];
      return;
    }
    if (S.rough === 'none') return;
    if (maze()) {
      rough = mazeRough(st.maze, S.rough === 'square' ? 4 : 6, S.rough === 'mixed');
      return;
    }
    const c = curCourse();
    const dark = (x: number, z: number) => reflect(arena.color(x, z)) < 20;
    const pts: [number, number][] = [];
    c.tiles.forEach((p, i) => {
      if (!p || p.ob || !ROUGH_KINDS.includes(p.k)) return;
      const ox = (i % c.cols) * TILE, oz = Math.floor(i / c.cols) * TILE;
      for (let u = 10; u <= 50; u += 1) for (let v = 10; v <= 50; v += 1) if (dark(ox + u, oz + v)) pts.push([ox + u, oz + v]);
    });
    const n = S.rough === 'square' ? 4 : 6;
    for (let tries = 0; rough.length < n && tries < 400 && pts.length; tries++) {
      const [x, z] = pts[Math.floor(Math.random() * pts.length)];
      if (rough.some((r) => Math.hypot((r.x0 + r.x1) / 2 - x, (r.z0 + r.z1) / 2 - z) < 25)) continue;
      // 선 방향 — 이 점을 지나는 방향 중 검정이 가장 길게 이어지는 쪽
      let best = 0, bestN = -1;
      for (let a = 0; a < 180; a += 5) {
        const r = (a * Math.PI) / 180;
        let k = 0;
        for (let t = -5; t <= 5; t += 0.5) if (dark(x + Math.cos(r) * t, z + Math.sin(r) * t)) k++;
        if (k > bestN) {
          bestN = k;
          best = r;
        }
      }
      const tilt = S.rough === 'mixed' && Math.random() < 0.5 ? (Math.random() < 0.5 ? 45 : 135) : 90;
      const a = best + (tilt * Math.PI) / 180;
      const hl = 8;
      rough.push({ x0: x - Math.cos(a) * hl, z0: z - Math.sin(a) * hl, x1: x + Math.cos(a) * hl, z1: z + Math.sin(a) * hl });
    }
  };
  /** 바퀴마다 막 넘은 요철 — 그 요철에서 2 cm 넘게 멀어질 때까지는 다시 세지 않음(제자리에서 넘나들며 빙빙 돌지 않게) */
  const justOver: (Rough | null)[] = [null, null];
  const segDist = (r: Rough, x: number, z: number) => {
    const vx = r.x1 - r.x0, vz = r.z1 - r.z0;
    const t = Math.max(0, Math.min(1, ((x - r.x0) * vx + (z - r.z0) * vz) / (vx * vx + vz * vz)));
    return Math.hypot(r.x0 + vx * t - x, r.z0 + vz * t - z);
  };
  /** 바퀴 w 가 (ax, az) → (bx, bz) 로 가며 요철을 넘었는지 */
  const crossRough = (w: number, ax: number, az: number, bx: number, bz: number) => {
    const j = justOver[w];
    if (j && segDist(j, bx, bz) > 2) justOver[w] = null;
    const hit = rough.find((r) => {
      if (r === justOver[w]) return false;
      const d1 = (bx - ax) * (r.z0 - az) - (bz - az) * (r.x0 - ax);
      const d2 = (bx - ax) * (r.z1 - az) - (bz - az) * (r.x1 - ax);
      const d3 = (r.x1 - r.x0) * (az - r.z0) - (r.z1 - r.z0) * (ax - r.x0);
      const d4 = (r.x1 - r.x0) * (bz - r.z0) - (r.z1 - r.z0) * (bx - r.x0);
      return d1 * d2 < 0 && d3 * d4 < 0;
    });
    if (hit) justOver[w] = hit;
    return !!hit;
  };
  /** 레스큐 라인 시소 — 기운 각(라디안), 들어오는 쪽이 내려가 있으면 − */
  const SEE_R = (SEE_TILT * Math.PI) / 180;
  let see = -SEE_R;
  /** 로봇 가운데의 높이 — 갑자기 바뀌면 떨어진 것 */
  let lastH = 0;
  const newMatch = (fresh = true) => {
    if (rline()) {
      const old = st.lMatch;
      const keep = !fresh && old && old.c === st.rline && !old.over && !old.finished;
      lMatch = keep ? old : new LineMatch(st.rline);
      lFail = keep ? st.lFail : null;
      st.lMatch = lMatch;
      st.lFail = lFail;
      see = -SEE_R;
      if (!keep || !st.zBalls) setupZone();
      else {
        balls = st.zBalls;
        // 다시 출발 — 잡고 있던 공 · 바구니 공은 처음 자리로
        balls.forEach((b, i) => {
          const v = st.rline.zone?.victims[i];
          if (v && (i === heldBall || b.top)) {
            b.x = v.x;
            b.z = v.z;
            b.top = false;
          }
        });
        heldBall = -1;
        basket = [];
        triDiscs = st.rline.zone ? [...triWall(st.rline.zone.green), ...triWall(st.rline.zone.red)] : [];
        zBoxes = st.rline.zone ? zoneWalls(st.rline.zone) : [];
      }
      buildRescue();
      rough = [...st.rline.bars, ...st.rline.debris];
      syncArena();
      return;
    }
    if (maze()) {
      mzMatch = new MazeMatch(st.maze);
      buildRescue();
      makeRough();
      buildRough();
      syncArena();
      return;
    }
    if (rmaze()) {
      rmMatch = new RMazeMatch(st.rmaze);
      buildRescue();
      makeRough();
      buildRough();
      syncArena();
      return;
    }
    match = new RescueMatch(curCourse());
    foul = null;
    buildRescue();
    makeRough();
    buildRough();
    syncArena();
    placeCan();
  };
  let foul: Foul | null = null;
  /** 페트병이 제 방 안에 있는지(규정 1.4.3) — order 의 차례로 */
  const bottleHome = (k: number) => {
    if (!match) return true;
    const room = match.order[k];
    return T.bottles.every((b, j) => b !== room || tileIndexAt(curCourse(), T.discs[j].x, T.discs[j].z) === room);
  };
  const toWorld = (i: number, p: Place, u: number, v: number): [number, number] => {
    const c = curCourse();
    const [x, z] = toTile(p, u, v);
    return [(i % c.cols) * TILE + x, Math.floor(i / c.cols) * TILE + z];
  };
  /** 레스큐 라인의 올라간 면(경사로 · 올라간 타일 · 시소) — 매트 그림을 그대로 입힌 사각형 */
  let seeMesh: THREE.Mesh | null = null;
  let seeAt = -1;
  const lineQuad = (i: number, y: (x: number, z: number) => number, m?: THREE.Mesh) => {
    const x0 = (i % LCOLS) * LT, z0 = Math.floor(i / LCOLS) * LT;
    const P = [[x0, z0], [x0 + LT, z0], [x0, z0 + LT], [x0 + LT, z0 + LT]];
    const pos = new Float32Array(12), uv = new Float32Array(8);
    P.forEach(([x, z], k) => {
      pos.set([x, y(x, z) + 0.05, z], k * 3);
      uv.set([x / MAT_W, 1 - z / MAT_D], k * 2);
    });
    if (m) {
      (m.geometry.getAttribute('position') as THREE.BufferAttribute).copyArray(pos).needsUpdate = true;
      m.geometry.computeVertexNormals();
      return m;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex([0, 2, 1, 1, 2, 3]);
    geo.computeVertexNormals();
    return new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95, side: THREE.DoubleSide }));
  };
  const updSee = () => {
    if (seeMesh && seeAt >= 0) lineQuad(seeAt, (x, z) => tileH(st.rline, seeAt, x, z, see), seeMesh);
  };
  let ballMeshes: THREE.Mesh[] = [];
  const placeBalls = () =>
    ballMeshes.forEach((m, i) => {
      const b = balls[i];
      if (!b) return;
      // 처음 경기장을 만들 때는 아무것도 잡지 않음 — 로봇(아직 없음)을 보지 않게 먼저 따짐
      const y = i === heldBall ? robotHolder.position.y + Math.max(BALL_R, armAt(robot.radius + BALL_R + 0.5, BALL_R)[1]) : b.top ? robotHolder.position.y + bodyOf().top + BALL_R + 0.4 : BALL_R;
      m.position.set(b.x, y, b.z);
    });
  const buildLine3d = () => {
    seeMesh = null;
    seeAt = -1;
    const c = st.rline;
    const post = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.8 });
    c.tiles.forEach((t, i) => {
      if (!t) return;
      const cx = (i % LCOLS) * LT + LT / 2, cz = Math.floor(i / LCOLS) * LT + LT / 2;
      if (t.k === 'seesaw') {
        seeAt = i;
        seeMesh = lineQuad(i, (x, z) => tileH(c, i, x, z, see));
        rq.add(seeMesh);
        // 가운데 경첩
        const hinge = new THREE.Mesh(new THREE.BoxGeometry(4, 1, 4), post);
        hinge.position.set(cx, 0.5, cz);
        rq.add(hinge);
        return;
      }
      if (!t.el) return;
      rq.add(lineQuad(i, (x, z) => tileH(c, i, x, z)));
      // 기둥 네 개(규정: 모서리 2.5 cm 기둥)
      for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        const px = cx + dx * (LT / 2 - 1.25), pz = cz + dz * (LT / 2 - 1.25);
        const hh = tileH(c, i, px, pz);
        if (hh < 0.5) continue;
        const m = new THREE.Mesh(new THREE.BoxGeometry(2.5, hh, 2.5), post);
        m.position.set(px, hh / 2, pz);
        rq.add(m);
      }
    });
    const brick = new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.75 });
    for (const b of c.blocks) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(b.x1 - b.x0, BLOCK_H, b.z1 - b.z0), brick);
      m.position.set((b.x0 + b.x1) / 2, BLOCK_H / 2, (b.z0 + b.z1) / 2);
      rq.add(m);
    }
    const white = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.6 });
    const black = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.6 });
    for (const b of c.bars) {
      const len = Math.hypot(b.x1 - b.x0, b.z1 - b.z0);
      const g = new THREE.Group();
      const bar = new THREE.Mesh(new THREE.BoxGeometry(len, 1, 1), white);
      const mid = new THREE.Mesh(new THREE.BoxGeometry(LLINE, 1.02, 1.02), black);
      g.add(bar, mid);
      g.position.set((b.x0 + b.x1) / 2, 0.5, (b.z0 + b.z1) / 2);
      g.rotation.y = -Math.atan2(b.z1 - b.z0, b.x1 - b.x0);
      rq.add(g);
    }
    // 구조 구역 — 벽(10 cm) · 대피 지점 빗변 벽(6 cm, 색) · 조난자 공
    ballMeshes = [];
    if (c.zone) {
      const z = c.zone;
      const wallM = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.7 });
      for (const b of zBoxes) {
        const m = new THREE.Mesh(new THREE.BoxGeometry(b.x1 - b.x0, ZONE_WALL, b.z1 - b.z0), wallM);
        m.position.set((b.x0 + b.x1) / 2, ZONE_WALL / 2, (b.z0 + b.z1) / 2);
        rq.add(m);
      }
      for (const [t, col] of [[z.green, 0x16a34a], [z.red, 0xdc2626]] as const) {
        const len = TRI * Math.SQRT2;
        const m = new THREE.Mesh(new THREE.BoxGeometry(len, TRI_H, 1), new THREE.MeshStandardMaterial({ color: col, roughness: 0.6 }));
        const ax = t.x + t.dx * TRI, az = t.z, bx = t.x, bz = t.z + t.dz * TRI;
        m.position.set((ax + bx) / 2, TRI_H / 2, (az + bz) / 2);
        m.rotation.y = -Math.atan2(bz - az, bx - ax);
        rq.add(m);
      }
      const silver = new THREE.MeshStandardMaterial({ color: 0xd4d4d8, metalness: 0.9, roughness: 0.2 });
      const dark = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.5 });
      for (const b of balls) {
        const m = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 20, 14), b.dead ? dark : silver);
        rq.add(m);
        ballMeshes.push(m);
      }
      placeBalls();
    }
    const wood = new THREE.MeshStandardMaterial({ color: 0xdcc39a, roughness: 0.8 });
    for (const d of c.debris) {
      const len = Math.hypot(d.x1 - d.x0, d.z1 - d.z0);
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, len, 8), wood);
      m.rotation.z = Math.PI / 2;
      const g = new THREE.Group();
      g.add(m);
      g.position.set((d.x0 + d.x1) / 2, 0.15, (d.z0 + d.z1) / 2);
      g.rotation.y = -Math.atan2(d.z1 - d.z0, d.x1 - d.x0);
      rq.add(g);
    }
  };
  // 레스큐 메이즈 구조 키트 — 주황 정육면체(1.6 cm)
  let kitMeshes: THREE.Mesh[] = [];
  const kitMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.6 });
  const clearKits = () => {
    for (const m of kitMeshes) m.removeFromParent();
    kitMeshes = [];
  };
  const dropKit = () => {
    if (!rmMatch) return;
    // 로봇 오른쪽 옆 바닥 — 벽 안이면 로봇 쪽으로 당김
    let k: Kit = at(pose, { fwd: 0, side: robot.radius + 2 });
    for (let t = 0; t < 10 && mzBoxes.some((b) => k.x > b.x0 - 1 && k.x < b.x1 + 1 && k.z > b.z0 - 1 && k.z < b.z1 + 1); t++) k = at(pose, { fwd: 0, side: robot.radius + 1 - t });
    rmMatch.dropKit(k);
    const m = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.6, 1.6), kitMat);
    m.position.set(k.x, 0.8, k.z);
    m.rotation.y = Math.random() * 3;
    rq.add(m);
    kitMeshes.push(m);
  };
  /** OpenMV 피해자 모드(4) — 낮은 포트의 OpenMV 는 로봇 오른쪽, 다음 것은 왼쪽을 봄(가로 60°, 25 cm 까지) */
  const seenVic = new Map<number, (typeof st.rmaze.victims)[number]>();
  const victimSeen = (port: number): number[] => {
    const cams = vb.sensorKinds().map((k, i) => (k === 'openmv' ? i : -1)).filter((i) => i >= 0);
    const side = cams.indexOf(port) === 1 ? -1 : 1;
    const c = at(pose, { fwd: 0, side: side * (robot.radius - 1) });
    const ah = pose.h + (side * Math.PI) / 2;
    const fx = Math.cos(ah), fz = Math.sin(ah);
    let best: number[] = [0, 0, 0, 0];
    let bd = 1e9;
    seenVic.delete(port);
    for (const v of st.rmaze.victims) {
      const dx = v.x - c.x, dz = v.z - c.z;
      const d = Math.hypot(dx, dz);
      if (d > 25 || d < 1) continue;
      if (dx * v.nx + dz * v.nz > 0) continue; // 벽 뒤
      const along = (dx * fx + dz * fz) / d;
      if (along < Math.cos((35 * Math.PI) / 180)) continue;
      // 사이에 벽이 있으면 안 보임(피해자가 붙은 벽은 빼고 — 1 cm 앞까지만 봄)
      const ex = v.x + v.nx, ez = v.z + v.nz;
      let blocked = false;
      for (const b of mzBoxes) {
        for (let t = 0.05; t < 1 && !blocked; t += 0.05) {
          const x = c.x + (ex - c.x) * t, z = c.z + (ez - c.z) * t;
          if (x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1) blocked = true;
        }
        if (blocked) break;
      }
      if (blocked || d >= bd) continue;
      bd = d;
      seenVic.set(port, v);
      const cross = (fx * dz - fz * dx) / d; // + 면 그림 오른쪽
      best = [1, v.kind === 'cog' ? 2 : 1, v.state, Math.round(160 + cross * 320)];
    }
    return best;
  };
  const buildRescue = () => {
    rq.clear();
    T = things(curCourse());
    mzBoxes = maze() ? mazeWalls(st.maze) : rmaze() ? [...rmazeWalls(st.rmaze), ...(st.rmaze.obst ?? [])] : [];
    if (rline()) {
      buildLine3d();
      return;
    }
    if (maze() || rmaze()) {
      // 미로 벽 — 나무 판(메이즈 베이직 15 cm · 레스큐 메이즈 12.5 cm)
      const wood = new THREE.MeshStandardMaterial({ color: 0xc8a97e, roughness: 0.8 });
      const wh = rmaze() ? RWALL_H : WALL_H;
      for (const b of maze() ? mzBoxes : rmazeWalls(st.rmaze)) {
        // 올라간 타일 · 경사로 옆 벽은 그 높이만큼 더 높게
        let base = 0;
        if (rmaze()) {
          const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
          for (const [dx, dz] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) base = Math.max(base, rmazeH(st.rmaze, cx + dx, cz + dz));
          if (b.x1 - b.x0 > 3) for (const f of [0.1, 0.9]) for (const dz of [-2, 2]) base = Math.max(base, rmazeH(st.rmaze, b.x0 + (b.x1 - b.x0) * f, cz + dz));
          if (b.z1 - b.z0 > 3) for (const f of [0.1, 0.9]) for (const dx of [-2, 2]) base = Math.max(base, rmazeH(st.rmaze, cx + dx, b.z0 + (b.z1 - b.z0) * f));
        }
        const m = new THREE.Mesh(new THREE.BoxGeometry(b.x1 - b.x0, wh + base, b.z1 - b.z0), wood);
        m.position.set((b.x0 + b.x1) / 2, (wh + base) / 2, (b.z0 + b.z1) / 2);
        rq.add(m);
      }
    }
    if (rmaze()) {
      // 경사로 · 올라간 타일 · 계단 — 윗면 네 모서리 높이를 주고 옆면은 바닥까지
      const floorTex = new THREE.CanvasTexture(matCanvas);
      const topMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, map: floorTex });
      const block = (x0: number, z0: number, x1: number, z1: number, hh: (x: number, z: number) => number) => {
        const P = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map(([x, z]) => [x, hh(x, z), z]);
        const pos: number[] = [], uv: number[] = [], idx: number[] = [];
        const quad = (a: number[], b: number[], c: number[], d: number[]) => {
          const k = pos.length / 3;
          for (const q of [a, b, c, d]) {
            pos.push(q[0], q[1], q[2]);
            uv.push(q[0] / RW, 1 - q[2] / RD);
          }
          idx.push(k, k + 2, k + 1, k, k + 3, k + 2);
        };
        quad(P[0], P[1], P[2], P[3]);
        const top = new THREE.BufferGeometry();
        top.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        top.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        top.setIndex(idx);
        top.computeVertexNormals();
        rq.add(new THREE.Mesh(top, topMat));
        pos.length = uv.length = idx.length = 0;
        for (let i = 0; i < 4; i++) {
          const a = P[i], b = P[(i + 1) % 4];
          if (a[1] < 0.01 && b[1] < 0.01) continue;
          quad([b[0], 0, b[2]], [a[0], 0, a[2]], a, b);
        }
        if (!pos.length) return;
        const sg = new THREE.BufferGeometry();
        sg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        sg.setIndex(idx);
        sg.computeVertexNormals();
        rq.add(new THREE.Mesh(sg, new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.9, side: THREE.DoubleSide })));
      };
      const m0 = st.rmaze;
      const H = (x: number, z: number) => rmazeH(m0, x, z);
      for (const q of m0.ramps ?? []) {
        const x0 = q.c * RMT, z0 = q.r * RMT;
        block(x0, z0, x0 + RMT, z0 + RMT, (x, z) => H(Math.min(Math.max(x, x0 + 0.01), x0 + RMT - 0.01), Math.min(Math.max(z, z0 + 0.01), z0 + RMT - 0.01)));
      }
      m0.el?.forEach((row, r) => row.forEach((e, c) => {
        if (e > 0) block(c * RMT, r * RMT, (c + 1) * RMT, (r + 1) * RMT, () => e);
      }));
      for (const q of m0.stairs ?? []) {
        const x0 = q.c * RMT, z0 = q.r * RMT;
        const cuts = [0, STEP_L, RMT - STEP_L, RMT];
        for (let i = 0; i < 3; i++) {
          const hh = i === 1 ? 2 * STEP_H : STEP_H;
          if (q.ew) block(x0 + cuts[i], z0, x0 + cuts[i + 1], z0 + RMT, () => hh);
          else block(x0, z0 + cuts[i], x0 + RMT, z0 + cuts[i + 1], () => hh);
        }
      }
      // 장애물(보라 상자, 높이 16 cm)
      for (const b of m0.obst ?? []) {
        const m = new THREE.Mesh(new THREE.BoxGeometry(b.x1 - b.x0, OBST_H, b.z1 - b.z0), new THREE.MeshStandardMaterial({ color: 0x7c3aed, roughness: 0.6 }));
        m.position.set((b.x0 + b.x1) / 2, OBST_H / 2, (b.z0 + b.z1) / 2);
        rq.add(m);
      }
      // 잔해(이쑤시개) · 과속방지턱(위험 구역은 2 cm)
      for (const d of m0.debris ?? []) {
        const len = Math.hypot(d.x1 - d.x0, d.z1 - d.z0);
        const m = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, len, 6), new THREE.MeshStandardMaterial({ color: 0xd6b47a }));
        m.rotation.z = Math.PI / 2;
        m.rotation.y = -Math.atan2(d.z1 - d.z0, d.x1 - d.x0);
        m.position.set((d.x0 + d.x1) / 2, 0.15, (d.z0 + d.z1) / 2);
        rq.add(m);
      }
      // 피해자 — 벽 면에 붙인 그림(지름 4 · 5 cm)
      for (const v of st.rmaze.victims) {
        const cv = document.createElement('canvas');
        cv.width = cv.height = 128;
        const g = cv.getContext('2d')!;
        drawVictim(g, v, 128);
        const tex = new THREE.CanvasTexture(cv);
        const sz = v.kind === 'cog' ? 5 : 4;
        const m = new THREE.Mesh(new THREE.PlaneGeometry(sz, sz), new THREE.MeshBasicMaterial({ map: tex, transparent: true }));
        m.position.set(v.x + v.nx * 0.08, VIC_Y, v.z + v.nz * 0.08);
        m.rotation.y = Math.atan2(v.nx, v.nz);
        rq.add(m);
      }
      kitMeshes = [];
    }
    if (!rescue()) return;
    const std = (c: number, o: Partial<THREE.MeshStandardMaterialParameters> = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.6, ...o });
    // 출입문 — 기둥 둘(2 개씩 들어 있음) + 위 막대
    for (let j = 0; j + 1 < T.boxes.length; j += 2) {
      const a = T.boxes[j], b = T.boxes[j + 1];
      for (const q of [a, b]) {
        const m = new THREE.Mesh(new THREE.BoxGeometry(q.x1 - q.x0, 22, q.z1 - q.z0), std(0xef4444));
        m.position.set((q.x0 + q.x1) / 2, 11, (q.z0 + q.z1) / 2);
        rq.add(m);
      }
      const x0 = Math.min(a.x0, b.x0), x1 = Math.max(a.x1, b.x1), z0 = Math.min(a.z0, b.z0), z1 = Math.max(a.z1, b.z1);
      const bar = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, 3, z1 - z0), std(0x2563eb));
      bar.position.set((x0 + x1) / 2, 23.5, (z0 + z1) / 2);
      rq.add(bar);
    }
    // 페트병 기둥(은박) — 밀리면 따라 움직임
    bottleMeshes = T.discs.map((d) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(d.r, d.r, 30, 28), std(0xc0c4cc, { metalness: 0.8, roughness: 0.3 }));
      m.position.set(d.x, 15, d.z);
      rq.add(m);
      return m;
    });
    // 언덕 — 높이 5 · 길이 28 · 폭 30, 언덕 위에는 선을 그리지 않음(타일 바닥의 선은 그대로)
    for (const r of T.ramps) {
      const pt = (u: number, v: number, y: number) => {
        const [x, z] = toWorld(r.i, r.p, u, v);
        return [x, y, z];
      };
      const quad = (a: number[], b: number[], c: number[], d: number[]) => [...a, ...b, ...c, ...a, ...c, ...d];
      const tri = (a: number[], b: number[], c: number[]) => [...a, ...b, ...c];
      const verts = [
        ...quad(pt(16, 15, 0), pt(30, 15, 5), pt(30, 45, 5), pt(16, 45, 0)),
        ...quad(pt(30, 15, 5), pt(44, 15, 0), pt(44, 45, 0), pt(30, 45, 5)),
        ...tri(pt(16, 15, 0), pt(44, 15, 0), pt(30, 15, 5)),
        ...tri(pt(16, 45, 0), pt(30, 45, 5), pt(44, 45, 0)),
      ];
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
      geo.computeVertexNormals();
      rq.add(new THREE.Mesh(geo, std(0xe5e7eb, { side: THREE.DoubleSide })));
    }
    // 과속방지턱 — 막대 셋
    for (const b of T.bumps) {
      for (const u of [20, 30, 40]) {
        const [x, z] = toWorld(b.i, b.p, u, 30);
        const [x2] = toWorld(b.i, b.p, u + 1, 30);
        const alongX = Math.abs(x2 - x) > 0.5;
        const m = new THREE.Mesh(new THREE.BoxGeometry(alongX ? 1.2 : 30, 0.8, alongX ? 30 : 1.2), std(0xf8fafc));
        m.position.set(x, 0.4, z);
        rq.add(m);
      }
    }
    rq.add(canMesh);
  };
  const roughGroup = new THREE.Group();
  const buildRough = () => {
    roughGroup.clear();
    for (const r of rough) {
      const len = Math.hypot(r.x1 - r.x0, r.z1 - r.z0);
      const m = new THREE.Mesh(new THREE.BoxGeometry(len, 1, 1), new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.7 }));
      m.position.set((r.x0 + r.x1) / 2, 0.5, (r.z0 + r.z1) / 2);
      m.rotation.y = -Math.atan2(r.z1 - r.z0, r.x1 - r.x0);
      roughGroup.add(m);
    }
    if (!roughGroup.parent) rq.add(roughGroup);
  };

  const arena: Arena = { w: MAT_W, d: MAT_D, walls: S.walls, boxes: [], discs: [], color: sampler(matCanvas) };
  const syncArena = () => {
    // 레스큐 베이직 경기장은 둘레에 벽이 없는 개방형
    arena.walls = S.walls && !rescue() && !maze() && !rline() && !rmaze();
    arena.boxes = [...(rescue() ? T.boxes : []), ...mzBoxes, ...(rline() ? [...st.rline.blocks, ...zBoxes] : []), ...(S.box ? [OBST] : [])];
    arena.discs = rescue() ? [...T.discs, ...(held ? [] : [can])] : zn() ? [...triDiscs, ...balls.filter((b, i) => i !== heldBall && !b.saved && !b.top)] : [];
    arena.shine = zn() ? (x, z) => (onSilver(zn(), x, z) ? 92 : undefined) : undefined;
    walls.visible = arena.walls;
    obst.visible = S.box;
  };
  const camK = () => Math.max(MAT_W / 180, MAT_D / 120);
  const setMat = (k: MatKind) => {
    S.mat = k;
    const w0 = MAT_W, d0 = MAT_D;
    const old = tex.image as HTMLCanvasElement;
    matCanvas = drawMat(k);
    // WebGL2 텍스처는 처음 올린 크기로 굳음 — 크기가 바뀌면(6 × 4 → 8 × 5 경기장 등) 버리고 새로 올려야 그림이 바뀜
    if (old.width !== matCanvas.width || old.height !== matCanvas.height) tex.dispose();
    tex.image = matCanvas;
    tex.needsUpdate = true;
    arena.color = sampler(matCanvas);
    if (w0 !== MAT_W || d0 !== MAT_D) {
      matMesh.geometry.dispose();
      matMesh.geometry = new THREE.PlaneGeometry(MAT_W, MAT_D);
      matMesh.position.set(MAT_W / 2, 0, MAT_D / 2);
      buildWalls();
      arena.w = MAT_W;
      arena.d = MAT_D;
      setView(S.view);
      size();
    }
    buildRescue();
    if (rescue() || maze() || rline() || rmaze()) newMatch();
    syncArena();
    board.hidden = editBar.hidden = !rescue();
    mzBoard.hidden = !maze();
    rmBoard.hidden = !rmaze();
    lBoard.hidden = !rline();
    if (!rescue()) editing = false;
  };
  buildRescue();
  if (rescue() || maze() || rline() || rmaze()) newMatch(false);
  syncArena();

  // 지나간 길
  const MAXP = 6000;
  const trailGeo = new THREE.BufferGeometry();
  trailGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAXP * 3), 3));
  trailGeo.setDrawRange(0, 0);
  const trail = new THREE.Line(trailGeo, new THREE.LineBasicMaterial({ color: 0xf97316 }));
  scene.add(trail);
  let trailN = 0;
  const addTrail = (x: number, z: number) => {
    const a = trailGeo.getAttribute('position') as THREE.BufferAttribute;
    if (trailN >= MAXP) return;
    if (trailN > 0) {
      const px = a.getX(trailN - 1), pz = a.getZ(trailN - 1);
      if (Math.hypot(px - x, pz - z) < 0.5) return;
    }
    a.setXYZ(trailN++, x, 0.15, z);
    a.needsUpdate = true;
    trailGeo.setDrawRange(0, trailN);
  };

  // 로봇
  const robotHolder = new THREE.Group();
  scene.add(robotHolder);
  const marks = new THREE.Group(); // 센서 자리 표시
  robotHolder.add(marks);
  let robot: Robot = basicRobot(vb.sensorKinds());
  let pose: Pose = { ...S.start };
  let h0 = pose.h;
  let rate = 0;
  let sprite: { c: HTMLCanvasElement; x0: number; z0: number } | null = null;
  const setRobot = (r: Robot) => {
    robotHolder.remove(robot.obj);
    robot = r;
    robotHolder.add(r.obj);
    S.cfg.radius = r.radius;
    drawMarks();
    if (flat) sprite = topSprite(r.obj);
  };
  const mountOf = (port: number, kind: Kind): Mount => {
    const kinds = vb.sensorKinds();
    const same = kinds.map((k, i) => (k === kind ? i : -1)).filter((i) => i >= 0);
    const list = robot.mounts[kind] ?? [];
    const m = list[same.indexOf(port)] ?? list[0] ?? DEFAULT_MOUNT[kind];
    // 레스큐 라인 — 기본 로봇의 컬러 센서 둘은 4 cm 간격(선 1.9 cm · 초록 표시 2.5 cm 를 놓치지 않게)
    if (kind === 'color' && rline() && robot.basic && same.length === 2) return { ...m, side: m.side < 0 ? -2 : 2 };
    return m;
  };
  const drawMarks = () => {
    marks.clear();
    vb.sensorKinds().forEach((k, port) => {
      if (k !== 'color' && k !== 'ultra' && k !== 'ir') return;
      const m = mountOf(port, k);
      const dot = new THREE.Mesh(new THREE.CircleGeometry(k === 'color' ? 0.7 : 0.5, 20), new THREE.MeshBasicMaterial({ color: k === 'color' ? 0xef4444 : 0x0ea5e9 }));
      dot.rotation.x = -Math.PI / 2;
      dot.position.set(m.fwd, 0.2, m.side);
      marks.add(dot);
    });
  };
  setRobot(robot);
  if (flat) sprite = topSprite(robot.obj);
  // 집게(레스큐 매트) — 로봇 앞 두 집게발, 집게 모터 각도만큼 오므라듦
  const jawMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5 });
  const jaws = new THREE.Group();
  const jawBase = new THREE.Mesh(new THREE.BoxGeometry(1, 3, 13), jawMat);
  const jawL = new THREE.Mesh(new THREE.BoxGeometry(7.5, 3, 0.8), jawMat);
  const jawR = new THREE.Mesh(new THREE.BoxGeometry(7.5, 3, 0.8), jawMat);
  jaws.add(jawBase, jawL, jawR);
  robotHolder.add(jaws);
  /** 집게발 사이 반 폭(cm) — 열림 6, 닫힘이면 캔에 닿는 데까지 */
  const jawOpen = () => {
    const t = Math.max(0, Math.min(1, gripDeg / 60));
    return Math.max(held ? CAN_R + 0.4 : heldBall >= 0 ? BALL_R + 0.4 : 1, 6 - t * 5);
  };
  /** 로봇 모형의 몸 크기(로봇 기준 앞 · 오른쪽 · 높이 cm) — 모형을 바꿀 때마다 다시 잼 */
  let bodyFor: Robot | null = null;
  let body = { f0: -8, f1: 8, s0: -7, s1: 7, top: 10 };
  function bodyOf() {
    if (bodyFor === robot) return body;
    const o = robot.obj, par = o.parent;
    if (par) par.remove(o);
    o.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(o);
    if (par) par.add(o);
    bodyFor = robot;
    if (!b.isEmpty()) body = { f0: b.min.x, f1: b.max.x, s0: b.min.z, s1: b.max.z, top: Math.max(6, b.max.y) };
    return body;
  }
  /** 팔이 도는 축(로봇 앞 cm, 높이 cm) — 몸 위 앞쪽 */
  const pivot = () => [robot.radius * 0.4, bodyOf().top] as const;
  const armRad = () => (Math.max(0, Math.min(180, liftDeg)) * Math.PI) / 180;
  /** 팔을 내렸을 때 (앞 f, 높이 y) 이던 점이 지금 팔 각도에서 어디인지 */
  function armAt(f: number, y: number): [number, number] {
    const [pf, py] = pivot(), a = armRad(), dx = f - pf, dy = y - py;
    return [pf + dx * Math.cos(a) - dy * Math.sin(a), py + dx * Math.sin(a) + dy * Math.cos(a)];
  }
  /** 바구니 가운데(로봇 앞 cm) — 몸 위, 팔 축 뒤 */
  function basketF() {
    const b = bodyOf();
    return Math.max(b.f0 + 4.5, pivot()[0] - 5);
  }
  /** 벽에 닿는 바깥 점들 — 몸 둘레(2 cm 마다) + 집게발 · 잡은 공(팔을 올리면 높이에 따라 낮은 벽을 넘거나 벽보다 높아 안 닿음) */
  const footprint = (): [number, number, boolean][] => {
    const b = bodyOf();
    const pts: [number, number, boolean][] = [];
    const nf = Math.max(1, Math.ceil((b.f1 - b.f0) / 2)), ns = Math.max(1, Math.ceil((b.s1 - b.s0) / 2));
    for (let i = 0; i <= nf; i++) {
      const f = b.f0 + ((b.f1 - b.f0) * i) / nf;
      pts.push([f, b.s0, false], [f, b.s1, false]);
    }
    for (let j = 1; j < ns; j++) {
      const sd = b.s0 + ((b.s1 - b.s0) * j) / ns;
      pts.push([b.f0, sd, false], [b.f1, sd, false]);
    }
    // 모서리는 둥글게 — 가운데에서 가장 먼 변까지의 거리보다 멀리 나가지 않음(제자리에서 돌 때 모서리가 쓸고 가는 원이 너무 크지 않게)
    const rb = Math.max(-b.f0, b.f1, -b.s0, b.s1);
    for (const q of pts) {
      const d = Math.hypot(q[0], q[1]);
      if (d > rb) {
        q[0] *= rb / d;
        q[1] *= rb / d;
      }
    }
    if (jaws.visible) {
      const add = (f0: number, y0: number, sd: number, half: number) => {
        const [f, y] = armAt(f0, y0);
        const low = y - half;
        if (low > ZONE_WALL + 0.5 || f < b.f1 - 0.5) return;
        pts.push([f, sd, low > TRI_H + 0.3]);
      };
      const f = robot.radius, w = jawOpen() + 0.8;
      for (let k = 0; k <= 5; k++) {
        add(f + (7.5 * k) / 5, 3, -w, 1.5);
        add(f + (7.5 * k) / 5, 3, w, 1.5);
      }
      if (heldBall >= 0) add(robot.radius + 2 * BALL_R + 0.5, BALL_R, 0, BALL_R);
    }
    return pts;
  };
  // 바구니 — 몸 위에 얹은 뚜껑 없는 상자(4.5 cm 공 셋), 뒤 아래 모서리를 축으로 뒤로 기울어 쏟음
  const basketMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.6, transparent: true, opacity: 0.85 });
  const basketG = new THREE.Group();
  {
    const L0 = 10, W = 11, H = 4.5, T = 0.4;
    const add = (w: number, h: number, d: number, x: number, y: number, z: number) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), basketMat);
      m.position.set(x, y, z);
      basketG.add(m);
    };
    add(L0, T, W, L0 / 2, T / 2, 0);
    add(T, H, W, 0, H / 2, 0);
    add(T, H, W, L0, H / 2, 0);
    add(L0, H, T, L0 / 2, H / 2, -W / 2);
    add(L0, H, T, L0 / 2, H / 2, W / 2);
  }
  robotHolder.add(basketG);
  const placeJaws = () => {
    if (robot.grip) {
      // 모형에 집게 · 우리가 있음 — 기본 집게발 대신 모형을 움직임
      jaws.visible = false;
      basketG.visible = false;
      robot.grip(rescue() ? gripDeg : 0);
      return;
    }
    jaws.visible = rescue() ? !robot.ownGrip : !!zn();
    basketG.visible = !!zn();
    if (!jaws.visible) return;
    const f = robot.radius;
    const w = jawOpen();
    if (zn()) {
      // 팔 축에서 돌림
      const [pf, py] = pivot();
      jaws.position.set(pf, py, 0);
      jaws.rotation.z = armRad();
      jawBase.position.set(f - pf, 3 - py, 0);
      jawL.position.set(f + 3.75 - pf, 3 - py, -w - 0.4);
      jawR.position.set(f + 3.75 - pf, 3 - py, w + 0.4);
      basketG.position.set(basketF() - 5, bodyOf().top, 0);
      basketG.rotation.z = liftDeg >= ARM_DUMP ? 0.9 : 0;
      return;
    }
    jaws.position.set(0, 0, 0);
    jaws.rotation.z = 0;
    jawBase.position.set(f, 3, 0);
    jawL.position.set(f + 3.75, 3, -w - 0.4);
    jawR.position.set(f + 3.75, 3, w + 0.4);
  };
  const place = () => {
    if (rline()) {
      // 경사로 · 시소 위에서는 앞뒤 · 좌우로 기울임
      const H = (f: number, s: number) => lineH(st.rline, pose.x + Math.cos(pose.h) * f - Math.sin(pose.h) * s, pose.z + Math.sin(pose.h) * f + Math.cos(pose.h) * s, see);
      const hF = H(5, 0), hB = H(-5, 0), hL = H(0, -5), hR = H(0, 5);
      robotHolder.position.set(pose.x, Math.max(lineH(st.rline, pose.x, pose.z, see), (hF + hB) / 2), pose.z);
      robotHolder.rotation.set(Math.atan2(hL - hR, 10), -pose.h, Math.atan2(hF - hB, 10), 'YZX');
    } else if (rmaze()) {
      // 경사로 · 계단 위에서는 앞뒤 · 좌우로 기울임
      const H = (f: number, s: number) => rmazeH(st.rmaze, pose.x + Math.cos(pose.h) * f - Math.sin(pose.h) * s, pose.z + Math.sin(pose.h) * f + Math.cos(pose.h) * s);
      const hF = H(6, 0), hB = H(-6, 0), hL = H(0, -6), hR = H(0, 6);
      robotHolder.position.set(pose.x, Math.max(H(0, 0), (hF + hB) / 2, (hL + hR) / 2), pose.z);
      robotHolder.rotation.set(Math.atan2(hL - hR, 12), -pose.h, Math.atan2(hF - hB, 12), 'YZX');
    } else {
      robotHolder.position.set(pose.x, rescue() ? heightAt(curCourse(), T, pose.x, pose.z) : 0, pose.z);
      robotHolder.rotation.set(0, -pose.h, 0, 'YZX');
    }
    placeJaws();
  };
  place();

  const loadModel = async (name: string, text: string) => {
    info.textContent = L('모형 부품을 받는 중…', 'Downloading the model parts…');
    try {
      const { group, missing } = await loadLDraw(text, (n) => (info.textContent = L(`모형 부품을 받는 중… ${n}`, `Downloading the model parts… ${n}`)));
      const r = ldrawRobot(group, text, name, S.flip);
      setRobot(r);
      S.cfg.track = r.track;
      trackIn.value = String(r.track);
      st.model = { name, text };
      localStorage.removeItem(PRESET_KEY);
      try {
        localStorage.setItem('ev3.world.model', JSON.stringify(st.model));
      } catch {
        /* 너무 큼 — 이번에만 */
      }
      save();
      const found = Object.entries(r.mounts).map(([k, v]) => `${k} ${v!.length}`).join(', ');
      info.textContent = L(`${name} — 바퀴 사이 ${r.track} cm 로 짐작했어요${found ? ` · 센서 ${found}` : ''}. 다르면 아래 칸을 고치세요.`, `${name}: the wheels look ${r.track} cm apart${found ? `; sensors ${found}` : ''}. Fix the boxes below if not.`)
        + (missing.length ? L(` 없는 부품 ${missing.length}개는 빼고 그렸어요.`, ` ${missing.length} missing parts were left out.`) : '');
    } catch (err) {
      info.textContent = L('모형을 그리지 못했어요: ', 'Could not draw the model: ') + ((err as Error).message || String(err));
    }
  };

  /** 미리 만든 로봇(robots.ts)으로 — 바퀴 지름 · 사이도 그 로봇 값으로 */
  const usePreset = (id: string) => {
    const make = PRESETS[id];
    if (!make) return;
    const p = make();
    st.model = null;
    localStorage.removeItem('ev3.world.model');
    localStorage.setItem(PRESET_KEY, id);
    setRobot(presetRobot(p));
    S.cfg.wheel = p.wheel;
    S.cfg.track = p.track;
    trackIn.value = String(p.track);
    save();
    place();
    info.textContent = L(`${p.ko} — 바퀴 지름 ${p.wheel} cm · 사이 ${p.track} cm`, `${p.en}: wheels ${p.wheel} cm, ${p.track} cm apart`);
  };

  /** Pixy 선 추적이 보는 바닥 — 구역 안에서는 벽 너머(입구 · 출구 타일 말고)가 안 보임 */
  const lineArena = (): Arena => {
    const z = zn();
    if (!z || !inZone(z, pose.x, pose.z)) return arena;
    const ok = new Set([z.ent.cell, z.ext.cell]);
    return { ...arena, color: (x, y) => (inZone(z, x, y) || ok.has(lineCell(x, y)) ? arena.color(x, y) : [255, 255, 255]) };
  };
  // 링크
  const link: WorldLink = {
    reset() {
      gripDeg = 0;
      liftDeg = 0;
      held = false;
      if (heldBall >= 0) {
        heldBall = -1;
        syncArena();
      }
      if (rescue()) {
        if (!match || match.over || match.done) newMatch();
        else if (match.time > 0) {
          match.restarts++;
          match.restart();
          placeCan(true);
        }
        foul = null;
        wasRunning = true;
      }
      if (maze()) {
        // 실행할 때마다 같은 미로에서 시간 · 점수를 처음부터
        mzMatch = new MazeMatch(st.maze);
        wasRunning = true;
      }
      kitDeg = 0;
      pose = { ...S.start };
      if (rmaze()) {
        // 진행 실패 뒤면 마지막 체크포인트에서 이어서, 아니면 같은 미로에서 처음부터
        if (rmMatch && rmMatch.fail && !rmMatch.over) {
          const q = rmMatch.restart();
          pose = { x: q.x, z: q.z, h: pose.h };
        } else {
          rmMatch = new RMazeMatch(st.rmaze);
          clearKits();
        }
        wasRunning = true;
      }
      if (rline()) {
        // 경기 중이면 진행 실패(심판이 이미 불렀으면 그대로) — 마지막 체크포인트에서 다시
        if (!lMatch || lMatch.over || lMatch.finished) newMatch();
        else if (lMatch.time > 0) pose = poseAt(st.rline, lMatch.lackOfProgress());
        lFail = st.lFail = null;
        // 시소는 로봇이 오는 쪽이 내려가게(규정 5.5.7: 진행 실패 때 유리한 쪽으로)
        see = -SEE_R;
        updSee();
        lastH = lineH(st.rline, pose.x, pose.z, see);
        wasRunning = true;
      }
      pixyX = (PW - 1) / 2;
      pixySeen = null;
      h0 = pose.h;
      rate = 0;
      trailN = 0;
      trailGeo.setDrawRange(0, 0);
      addTrail(pose.x, pose.z);
    },
    step(dt, moved) {
      const before = pose.h;
      const r = drive(pose, rline() ? { ...S.cfg, pts: footprint() } : S.cfg, arena, (moved[S.cfg.left] ?? 0) * (vb.mirrorLeft ? -1 : 1), moved[S.cfg.right] ?? 0);
      if ((rescue() || maze() || rline() || rmaze()) && rough.length) {
        // 요철을 넘는 바퀴는 0.6 cm 덜 감 — 한쪽 바퀴만 넘으면(비스듬한 요철) 로봇이 그쪽으로 살짝 틀어짐
        const half = S.cfg.track / 2;
        const back = Math.sign((r.pose.x - pose.x) * Math.cos(pose.h) + (r.pose.z - pose.z) * Math.sin(pose.h));
        let lose = 0, turnBy = 0;
        for (const sd of [-half, half]) {
          const a = at(pose, { fwd: 0, side: sd }), b = at(r.pose, { fwd: 0, side: sd });
          if (crossRough(sd < 0 ? 0 : 1, a.x, a.z, b.x, b.z)) {
            lose += 0.3;
            turnBy += (sd < 0 ? -1 : 1) * (0.6 / S.cfg.track);
          }
        }
        if (lose) {
          // 넘은 자리에서 뒤로 밀지는 않음(그러면 다시 넘느라 그 자리에 갇힘) — 간 거리만 조금 줄이고 방향을 틂
          const step = Math.hypot(r.pose.x - pose.x, r.pose.z - pose.z);
          const k = Math.min(lose, step * 0.3);
          r.pose.x -= Math.cos(r.pose.h) * k * back;
          r.pose.z -= Math.sin(r.pose.h) * k * back;
          r.pose.h += turnBy * back;
        }
      }
      pose = r.pose;
      if (rescue()) {
        const was = gripDeg;
        gripDeg += moved[gripPort()] ?? 0;
        if (!held && was < 60 && gripDeg >= 60) {
          // 닫힐 때 캔이 집게 사이(로봇 앞 몇 cm, 가운데)에 있으면 잡음
          const dx = can.x - pose.x, dz = can.z - pose.z;
          const f = dx * Math.cos(pose.h) + dz * Math.sin(pose.h);
          const sd = -dx * Math.sin(pose.h) + dz * Math.cos(pose.h);
          const hf = robot.hold ?? robot.radius + CAN_R + 0.5;
          if (f > hf - CAN_R - 1.5 && f < hf + 4.5 && Math.abs(sd) < 4) holdCan(true);
        } else if (held && gripDeg <= 30) holdCan(false);
        if (held) carry();
      } else if (zn()) {
        const was = gripDeg;
        gripDeg += moved[gripPort()] ?? 0;
        const wasL = liftDeg;
        liftDeg += moved[liftPort()] ?? 0;
        if (wasL < ARM_DUMP && liftDeg >= ARM_DUMP) dumpBasket();
        if (heldBall < 0 && was < 60 && gripDeg >= 60) {
          // 닫힐 때 집게 사이(로봇 앞, 가운데)에 공이 있으면 잡음
          const i = balls.findIndex((b) => {
            if (b.saved) return false;
            const dx = b.x - pose.x, dz = b.z - pose.z;
            const f = dx * Math.cos(pose.h) + dz * Math.sin(pose.h);
            const sd = -dx * Math.sin(pose.h) + dz * Math.cos(pose.h);
            return f > robot.radius - 1 && f < robot.radius + BALL_R + 5 && Math.abs(sd) < 4;
          });
          if (i >= 0) {
            heldBall = i;
            syncArena();
          }
        } else if (heldBall >= 0 && gripDeg <= 30) releaseBall();
        if (heldBall >= 0) carryBall();
        carryBasket();
      }
      rate = dt > 0 ? (((pose.h - before) * 180) / Math.PI) * (1000 / dt) : 0;
      addTrail(pose.x, pose.z);
      if (maze() && mzMatch) mzMatch.update(dt, pose.x, pose.z, S.cfg.radius, vb.screenText(), vb.ledColor());
      if (rmaze() && rmMatch) {
        // 구조 키트 — 바퀴 아닌 첫 모터를 + 로 90° 돌릴 때마다 로봇 오른쪽으로 하나
        const was = kitDeg;
        kitDeg += moved[gripPort()] ?? 0;
        for (let k = Math.floor(was / 90) + 1; k <= Math.floor(kitDeg / 90); k++) dropKit();
        // 초록은 EV3 가 돌 때 늘 켜 두는 불이라 신호로 보지 않음 — 빨강 · 주황만
        const led = vb.ledColor();
        rmMatch.update(dt, pose.x, pose.z, pose.h, S.cfg.radius, led === 'green' ? '' : led, L);
      }
      if (rline() && lMatch) {
        // 시소 — 로봇 가운데가 경첩을 지나면 반대로 기욺(초당 60°)
        const ci = Math.floor(pose.z / LT) * LCOLS + Math.floor(pose.x / LT);
        if (ci === seeAt && seeAt >= 0) {
          const t = st.rline.tiles[seeAt]!;
          const cx = (seeAt % LCOLS) * LT + LT / 2, cz = Math.floor(seeAt / LCOLS) * LT + LT / 2;
          const along = 0.5 - ((pose.x - cx) * (t.ends[0] === 'E' ? 1 : t.ends[0] === 'W' ? -1 : 0) + (pose.z - cz) * (t.ends[0] === 'S' ? 1 : t.ends[0] === 'N' ? -1 : 0)) / LT;
          const want = along > 0.5 ? SEE_R : -SEE_R;
          const stepA = ((60 * Math.PI) / 180) * (dt / 1000);
          const was = see;
          see = Math.abs(want - see) < stepA ? want : see + Math.sign(want - see) * stepA;
          if (see !== was) updSee();
        }
        // 높이가 한 번에 많이 바뀌면 떨어진 것(올라간 타일 · 시소 옆으로)
        const hNow = lineH(st.rline, pose.x, pose.z, see);
        if (Math.abs(hNow - lastH) > 2.5) lMatch.fall(S.judge);
        lastH = hNow;
        // 바퀴 사이 검은 선 — 차례가 아닌 타일은 그 선에 닿아야 진행 실패
        const half = S.cfg.track / 2;
        let onLine = false;
        for (let sd = -half; sd <= half + 0.01; sd += 1) {
          const q = at(pose, { fwd: 0, side: sd });
          if (reflect(arena.color(q.x, q.z)) < 45) onLine = true;
        }
        const f = lMatch.update(dt, pose.x, pose.z, S.judge, onLine) ?? lMatch.fail;
        if (f) lFail = st.lFail = f;
      }
      if (rescue() && match && !match.over && !match.done) {
        // 두 바퀴 사이에 선이 있는지 · 바퀴가 경기장(놓인 타일) 밖인지
        const c = curCourse();
        const half = S.cfg.track / 2;
        let onLine = false, out = false;
        for (let sd = -half; sd <= half + 0.01; sd += 1) {
          const q = at(pose, { fwd: 0, side: sd });
          if (reflect(arena.color(q.x, q.z)) < 45) onLine = true;
          if (Math.abs(sd) > half - 0.5) {
            const ti = tileIndexAt(c, q.x, q.z);
            if (ti < 0 || !c.tiles[ti]) out = true;
          }
        }
        const f = match.update(dt, pose.x, pose.z, onLine, out);
        if (r.bump && T.boxes.some((b) => pose.x > b.x0 - S.cfg.radius - 1 && pose.x < b.x1 + S.cfg.radius + 1 && pose.z > b.z0 - S.cfg.radius - 1 && pose.z < b.z1 + S.cfg.radius + 1)) {
          match.gate();
          foul = 'gate';
        } else if (f && S.judge) foul = f;
      }
    },
    iic(port, wr) {
      if (vb.sensorKinds()[port] !== 'pixy') return undefined;
      if (wr[1] === 0x5a) {
        // 선 추적 — turn 바이트(−127 ~ 127 = ±180°, + 왼쪽)
        const t = wr[2] > 127 ? wr[2] - 256 : wr[2] ?? 0;
        const seen = traceLine(darkView(lineArena(), pose), (t * 180) / 127, pixyX);
        pixyX = seen.tail ? seen.tail.x : (PW - 1) / 2;
        pixySeen = seen;
        return legoLine(seen);
      }
      if (wr[1] === 0x5e) return legoRGB(arena, pose, wr[2] ?? 0, wr[3] ?? 0);
      // 물체 신호 — 구조 구역의 공 · 대피 지점 · 출구 띠(카메라는 로봇 앞)
      const z = zn();
      if (z && wr[1] >= 0x50 && wr[1] <= 0x57) return legoBlocks(zoneBlobs(z, pose, robot.radius, balls, heldBall), wr[1]);
      return undefined;
    },
    sense(port, kind, mode, k) {
      if (kind === 'openmv') return rmaze() && mode === 4 ? (victimSeen(port)[k] ?? 0) : undefined;
      if (kind !== 'color' && kind !== 'ultra' && kind !== 'gyro' && kind !== 'touch' && kind !== 'ir') return undefined;
      return sense(arena, kind, mountOf(port, kind), { pose, h0, rate }, mode, k);
    },
  };
  vb.world = link;
  // 매트가 늦게 열려 프로그램이 이미 돌고 있으면(🤖 매트에서 실행) 지금을 출발로
  queueMicrotask(() => {
    if (vb.isRunning) link.reset();
  });
  if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__rw = { match: () => match, pose: () => pose, arena: () => arena, cfg: () => S.cfg, can: () => can, things: () => T, held: () => held, grip: () => gripDeg, rough: () => rough, courses: () => COURSES, mz: () => mzMatch, maze: () => st.maze, rl: () => st.rline, rm: () => rmMatch, rmaze: () => st.rmaze, setRm: (m: RMaze) => { st.rmaze = m; setMat("rmaze"); S.start = startFor("rmaze"); pose = { ...S.start }; }, balls: () => balls, hb: () => heldBall, setRl: (c: LCourse) => { setGrid(c); st.rline = c; setMat('rline'); setupZone(); syncArena(); S.start = startFor('rline'); pose = { ...S.start }; }, see: () => see, put: (q: Partial<Pose>) => { pose = { ...pose, ...q }; }, replay: (g: number, h: boolean) => { gripDeg = g; held = h; }, px: () => pixySeen, lm: () => lMatch, draw: () => { place(); if (flat) drawFlat(); }, flat: () => flat, gl: (c?: number[]) => { place(); if (!renderer) return null; if (c) { cam.position.set(c[0], c[1], c[2]); ctl.target.set(c[3], c[4], c[5]); } ctl.update(); renderer.render(scene, cam); return renderer.domElement; } };

  // 놓기 — 실행 중이 아닐 때 매트를 누르면 그 자리로
  const ray = new THREE.Raycaster();
  let downAt: { x: number; y: number } | null = null;
  surface.addEventListener('pointerdown', (e) => (downAt = { x: e.clientX, y: e.clientY }));
  surface.addEventListener('pointerup', (e) => {
    if (!downAt || Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) > 4 || vb.isRunning) return;
    const b = surface.getBoundingClientRect();
    let px: number, pz: number;
    if (flat) {
      px = ((e.clientX - b.left) / b.width) * MAT_W;
      pz = ((e.clientY - b.top) / b.height) * MAT_D;
    } else {
      ray.setFromCamera(new THREE.Vector2(((e.clientX - b.left) / b.width) * 2 - 1, -((e.clientY - b.top) / b.height) * 2 + 1), cam);
      const hit = ray.intersectObject(matMesh)[0];
      if (!hit) return;
      px = hit.point.x;
      pz = hit.point.z;
    }
    if (editing && rescue()) {
      const c = curCourse();
      const col = Math.floor(px / TILE), row = Math.floor(pz / TILE);
      if (col >= 0 && row >= 0 && col < c.cols && row < c.rows) pickCell(row * c.cols + col);
      return;
    }
    S.start = { x: Math.round(px), z: Math.round(pz), h: S.start.h };
    pose = { ...S.start };
    save();
  });
  const turn = (deg: number) => {
    if (vb.isRunning) return;
    S.start = { ...S.start, h: S.start.h + (deg * Math.PI) / 180 };
    pose = { ...S.start };
    save();
  };

  // 보기
  const setView = (v: Saved['view']) => {
    S.view = v;
    const k = camK();
    if (v === 'top') {
      cam.position.set(MAT_W / 2, 210 * k, MAT_D / 2 + 0.01);
      ctl.target.set(MAT_W / 2, 0, MAT_D / 2);
    } else if (v === 'angle') {
      cam.position.set(MAT_W / 2, 120 * k, MAT_D + 110 * k);
      ctl.target.set(MAT_W / 2, 0, MAT_D / 2);
    }
    ctl.enabled = v !== 'follow';
    save();
  };
  setView(S.view);

  // 그리기
  const size = () => {
    let w = wrap.clientWidth || 600;
    // 크게 보기 — 창 높이에 맞춤(위 머리줄 · 점수판 몫을 빼고)
    const big = box.classList.contains('rw-big');
    const room = big ? Math.max(240, window.innerHeight - wrap.getBoundingClientRect().top - 16) : 0;
    if (flat) {
      if (big) w = Math.min(w, (room * MAT_W) / MAT_D);
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      flat.width = Math.round(w * dpr);
      flat.height = Math.round(((w * MAT_D) / MAT_W) * dpr);
      flat.style.width = w + 'px';
      flat.style.height = (w * MAT_D) / MAT_W + 'px';
      return;
    }
    const hh = big ? Math.round(room) : Math.round(Math.min(Math.max(320, window.innerHeight - 260), Math.max(260, w * 0.62)));
    renderer!.setSize(w, hh);
    cam.aspect = w / hh;
    cam.updateProjectionMatrix();
  };
  const ro = new ResizeObserver(size);
  ro.observe(wrap);
  let raf = 0;
  // 그림용 셰이더 미리 만들기 — 숨겨 둔 물체가 경기 중에 처음 보이면 브라우저가 그때 셰이더를 마무리해
  // 느린 컴퓨터에서 화면이 0.5 ~ 1초 멈추고, 그동안 로봇 위치 · 센서가 갱신되지 않음(빨리 달리면 선을 놓침).
  // 장면에 물체가 늘거나 줄면(매트 · 로봇 바꿈) 실행하지 않는 동안 숨긴 것까지 잠깐 다 보이게 해서 한 번 그려 둠.
  let warmSig = -1;
  const warm = () => {
    if (!renderer) return;
    let n = 0;
    scene.traverse(() => n++);
    if (n === warmSig) return;
    warmSig = n;
    // 숨긴 것은 잠깐 보이게, 화면 밖이라 건너뛰는 것(frustum culling)도 건너뛰지 않게 해서 한 번 그림
    const hidden: THREE.Object3D[] = [];
    const culled: THREE.Object3D[] = [];
    scene.traverse((o) => {
      if (!o.visible) {
        hidden.push(o);
        o.visible = true;
      }
      if (o.frustumCulled) {
        culled.push(o);
        o.frustumCulled = false;
      }
    });
    renderer.compile(scene, cam);
    renderer.render(scene, cam);
    for (const o of hidden) o.visible = false;
    for (const o of culled) o.frustumCulled = true;
  };
  const loop = () => {
    if (!wrap.isConnected && raf) {
      stopAll();
      return;
    }
    place();
    if (!vb.isRunning) warm();
    const runTxt = vb.isRunning ? L('■ 멈춤', '■ Stop') : L('▶ 실행', '▶ Run');
    if (bigRun.textContent !== runTxt) bigRun.textContent = runTxt;
    if (rescue()) {
      canMesh.position.set(can.x, CAN_H / 2, can.z);
      bottleMeshes.forEach((m, j) => T.discs[j] && m.position.set(T.discs[j].x, 15, T.discs[j].z));
      selMesh.visible = editing && cell >= 0;
      if ((match?.over || foul) && vb.isRunning) vb.stop();
      if (wasRunning && !vb.isRunning) {
        wasRunning = false;
        if (match && !foul && !held) match.end(pose.x, pose.z, can);
      }
      showBoard();
    }
    if (rline()) {
      placeBalls();
      if (lMatch && (lMatch.over || lMatch.finished || lFail) && vb.isRunning) vb.stop();
      if (wasRunning && !vb.isRunning) {
        wasRunning = false;
        if (lMatch && !lFail) lMatch.end(pose.x, pose.z);
      }
      showLineBoard();
    }
    if (rmaze()) {
      if (rmMatch && (rmMatch.over || rmMatch.fail) && vb.isRunning) vb.stop();
      if (wasRunning && !vb.isRunning) {
        wasRunning = false;
        if (rmMatch && !rmMatch.fail && !rmMatch.over) rmMatch.finish();
      }
      showRMazeBoard();
    }
    if (maze()) {
      if (mzMatch && (mzMatch.over || mzMatch.escaped) && vb.isRunning) vb.stop();
      if (wasRunning && !vb.isRunning) {
        wasRunning = false;
        mzMatch?.end(pose.x, S.cfg.radius);
      }
      showMazeBoard();
    }
    drawPixy();
    drawOmv();
    if (flat) {
      drawFlat();
      raf = requestAnimationFrame(loop);
      return;
    }
    if (S.view === 'follow') {
      const back = 45;
      cam.position.set(pose.x - Math.cos(pose.h) * back, 32, pose.z - Math.sin(pose.h) * back);
      cam.lookAt(pose.x + Math.cos(pose.h) * 15, 0, pose.z + Math.sin(pose.h) * 15);
    } else ctl.update();
    renderer!.render(scene, cam);
    raf = requestAnimationFrame(loop);
  };
  let pixyTick = 0;
  const pixyImg = Object.assign(document.createElement('canvas'), { width: PW, height: PH });
  const SIG_COL = ['', '#cbd5e1', '#111827', '#16a34a', '#dc2626'];
  const SIG_NAME = ['', L('은색 공', 'silver'), L('검정', 'black'), L('초록', 'green'), L('빨강', 'red')];
  const drawPixy = () => {
    const on = vb.sensorKinds().includes('pixy');
    pixyCv.hidden = !on;
    if (!on) return vb.pixyFrame(null);
    if (pixyTick++ % 3) return;
    drawPixyView();
    // 가상 브릭 탭 Pixy2 칸에도 같은 그림
    vb.pixyFrame(pixyCv);
  };
  const drawPixyView = () => {
    const g = pixyCv.getContext('2d');
    if (!g) return;
    const W = pixyCv.width, H = pixyCv.height;
    const z = zn();
    const cam = at(pose, { fwd: robot.radius, side: 0 });
    g.fillStyle = '#1f2937';
    g.fillRect(0, 0, W, H);
    g.font = 'bold 12px system-ui, sans-serif';
    g.textBaseline = 'top';
    if (z && inZone(z, cam.x, cam.z)) {
      // 물체 신호 — 레고판 좌표(가로 0 ~ 255, 세로 0 ~ 199)
      for (const b of zoneBlobs(z, pose, robot.radius, balls, heldBall)) {
        const x = (b.x / 255) * W, y = (b.y / 199) * H, w = (b.w / 255) * W, hh = (b.h / 199) * H;
        g.fillStyle = SIG_COL[b.sig] + 'cc';
        g.fillRect(x - w / 2, y - hh / 2, w, hh);
        g.strokeStyle = b.sig === 2 ? '#f8fafc' : '#facc15';
        g.lineWidth = 1.5;
        g.strokeRect(x - w / 2, y - hh / 2, w, hh);
        g.fillStyle = '#f8fafc';
        g.fillText(b.sig + ' ' + SIG_NAME[b.sig], Math.min(W - 60, Math.max(2, x - w / 2)), Math.max(16, y - hh / 2 - 14));
      }
      g.fillStyle = '#facc15';
      g.fillText(L('Pixy2 · 물체 신호', 'Pixy2 · objects'), 6, 4);
      return;
    }
    // 선 추적 — 79 × 52 검은 칸, 벡터(꼬리 → 머리)
    const la = lineArena();
    const dark = darkView(la, pose);
    const sx = W / PW, sy = H / PH;
    // 카메라가 보는 바닥 색(79 × 52 를 늘림) — 선 추적은 이 중 어두운 칸만 씀
    const img = pixyImg.getContext('2d')!;
    const id = img.createImageData(PW, PH);
    for (let y = 0; y < PH; y++)
      for (let x = 0; x < PW; x++) {
        const q = viewPoint(pose, x, y);
        const c = la.color(q.x, q.z) ?? [200, 205, 212];
        const k = (y * PW + x) * 4;
        id.data[k] = c[0];
        id.data[k + 1] = c[1];
        id.data[k + 2] = c[2];
        id.data[k + 3] = 255;
      }
    img.putImageData(id, 0, 0);
    g.imageSmoothingEnabled = false;
    g.drawImage(pixyImg, 0, 0, W, H);
    const seen = vb.isRunning && pixySeen ? pixySeen : traceLine(dark, 0, pixyX);
    if (seen.tail && seen.head) {
      const tx = (seen.tail.x + 0.5) * sx, ty = (seen.tail.y + 0.5) * sy, hx = (seen.head.x + 0.5) * sx, hy = (seen.head.y + 0.5) * sy;
      g.strokeStyle = '#9333ea';
      g.lineWidth = 4;
      g.beginPath();
      g.moveTo(tx, ty);
      g.lineTo(hx, hy);
      g.stroke();
      const a = Math.atan2(hy - ty, hx - tx);
      g.fillStyle = seen.n ? '#f59e0b' : '#9333ea';
      g.beginPath();
      g.moveTo(hx + Math.cos(a) * 10, hy + Math.sin(a) * 10);
      g.lineTo(hx + Math.cos(a + 2.4) * 10, hy + Math.sin(a + 2.4) * 10);
      g.lineTo(hx + Math.cos(a - 2.4) * 10, hy + Math.sin(a - 2.4) * 10);
      g.fill();
    }
    g.fillStyle = 'rgba(31,41,55,0.75)';
    g.fillRect(0, 0, W, 20);
    g.fillStyle = '#facc15';
    g.fillText(L('Pixy2 · 선 추적', 'Pixy2 · line') + (seen.n ? L(' · 교차로', ' · intersection') : !seen.tail ? L(' · 선 없음', ' · no line') : ''), 6, 4);
  };
  // OpenMV — 카메라 자리에서 3D 장면을 작게 그려 읽음(160 × 120), 포트마다
  const OW = 160, OH = 120;
  const omvRT = renderer ? new THREE.WebGLRenderTarget(OW, OH) : null;
  if (omvRT) omvRT.texture.colorSpace = THREE.SRGBColorSpace;
  const omvCam = new THREE.PerspectiveCamera((2 * Math.atan(Math.tan((35 * Math.PI) / 180) * 0.75) * 180) / Math.PI, OW / OH, 0.5, 500);
  const omvBuf = new Uint8Array(OW * OH * 4);
  const omvImg = new Map<number, HTMLCanvasElement>();
  let omvTick = 0;
  let omvPorts: number[] = [];
  const drawOmv = () => {
    const cams = rmaze() ? vb.sensorKinds().map((k, i) => (k === 'openmv' ? i : -1)).filter((i) => i >= 0) : [];
    for (const p of omvPorts) if (!cams.includes(p)) vb.omvFrame(p, null);
    omvPorts = cams;
    omvCv.hidden = !cams.length;
    // 3D 장면을 한 번 더 그려 읽어 와서 무거움 — 0.15초에 한 번만
    const now = performance.now();
    if (!cams.length || now - omvTick < 150) return;
    omvTick = now;
    const W = 256 * cams.length, H = 192;
    if (omvCv.width !== W) omvCv.width = W;
    omvCv.classList.toggle('two', cams.length > 1);
    const g = omvCv.getContext('2d');
    if (!g) return;
    cams.forEach((port, k) => {
      const side = k === 1 ? -1 : 1;
      let img = omvImg.get(port);
      if (!img) omvImg.set(port, (img = Object.assign(document.createElement('canvas'), { width: OW, height: OH })));
      const ig = img.getContext('2d')!;
      const c = at(pose, { fwd: 0, side: side * (robot.radius + 1) });
      const ah = pose.h + (side * Math.PI) / 2;
      const y = VIC_Y + rmazeH(st.rmaze, pose.x, pose.z);
      omvCam.position.set(c.x, y, c.z);
      omvCam.lookAt(c.x + Math.cos(ah) * 10, y, c.z + Math.sin(ah) * 10);
      omvCam.updateMatrixWorld();
      if (renderer && omvRT) {
        renderer.setRenderTarget(omvRT);
        renderer.render(scene, omvCam);
        renderer.readRenderTargetPixels(omvRT, 0, 0, OW, OH, omvBuf);
        renderer.setRenderTarget(null);
        const id = ig.createImageData(OW, OH);
        // 아래에서 위로 읽힘 — 뒤집어 넣음
        for (let r = 0; r < OH; r++) id.data.set(omvBuf.subarray((OH - 1 - r) * OW * 4, (OH - r) * OW * 4), r * OW * 4);
        ig.putImageData(id, 0, 0);
      } else {
        ig.fillStyle = '#334155';
        ig.fillRect(0, 0, OW, OH);
        ig.fillStyle = '#cbd5e1';
        ig.font = '11px system-ui, sans-serif';
        ig.textAlign = 'center';
        ig.fillText(L('3D 화면에서 보여요', 'Shown in the 3D view'), OW / 2, OH / 2);
        ig.textAlign = 'start';
      }
      // 피해자를 찾았으면 네모 · 이름(프로그램이 받는 값과 같음)
      const s = victimSeen(port);
      const v = seenVic.get(port);
      if (s[0] && v) {
        // 벽에 붙은 그림(지름 4 · 5 cm)의 네 모서리를 카메라 그림에 옮겨 네모 — 가까워 그림 밖으로 나가면 그림 안으로 잘라 늘 네 변이 보이게
        const hs = (v.kind === 'cog' ? 5 : 4) / 2 + 0.4, tx = -v.nz, tz = v.nx;
        let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
        for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
          const q = new THREE.Vector3(v.x + tx * hs * a, VIC_Y + hs * b, v.z + tz * hs * a).project(omvCam);
          const qx = ((q.x + 1) / 2) * OW, qy = ((1 - q.y) / 2) * OH;
          x0 = Math.min(x0, qx); x1 = Math.max(x1, qx); y0 = Math.min(y0, qy); y1 = Math.max(y1, qy);
        }
        x0 = Math.max(1, x0); y0 = Math.max(14, y0); x1 = Math.min(OW - 1, x1); y1 = Math.min(OH - 1, y1); // 위 14 = 창 제목 띠 아래
        const px = (x0 + x1) / 2, py = (y0 + y1) / 2, half = (y1 - y0) / 2;
        ig.strokeStyle = '#facc15';
        ig.lineWidth = 2;
        ig.strokeRect(x0, y0, x1 - x0, y1 - y0);
        const name = (s[1] === 2 ? L('동심원', 'rings') : L('스마일', 'smiley')) + ' · ' + [L('다치지 않음', 'unharmed'), L('안정', 'stable'), L('다침', 'harmed')][s[2]];
        ig.font = 'bold 10px system-ui, sans-serif';
        const tw = ig.measureText(name).width + 6;
        const lx = Math.max(0, Math.min(OW - tw, px - tw / 2)), ly = py - half >= 16 ? py - half - 14 : Math.min(OH - 13, py + half + 2);
        ig.fillStyle = 'rgba(17,24,39,0.8)';
        ig.fillRect(lx, ly, tw, 13);
        ig.fillStyle = '#facc15';
        ig.fillText(name, lx + 3, ly + 10);
      }
      vb.omvFrame(port, img);
      g.imageSmoothingEnabled = true;
      g.drawImage(img, k * 256, 0, 256, H);
      g.fillStyle = 'rgba(31,41,55,0.75)';
      g.fillRect(k * 256, 0, 256, 20);
      g.fillStyle = '#4ade80';
      g.font = 'bold 12px system-ui, sans-serif';
      g.textBaseline = 'top';
      g.fillText(`OpenMV · ${L('포트', 'port')} ${port + 1} · ${side > 0 ? L('오른쪽', 'right') : L('왼쪽', 'left')}`, k * 256 + 6, 4);
      if (k) {
        g.fillStyle = '#16a34a';
        g.fillRect(k * 256 - 1, 0, 2, H);
      }
    });
  };
  const drawFlat = () => {
    const g = flat!.getContext('2d')!;
    const k = flat!.width / MAT_W;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(matCanvas, 0, 0, flat!.width, flat!.height);
    g.scale(k, k);
    if (S.box) {
      g.fillStyle = '#8b5cf6';
      g.fillRect(OBST.x0, OBST.z0, OBST.x1 - OBST.x0, OBST.z1 - OBST.z0);
    }
    if (rescue()) {
      for (const r of T.ramps) {
        const [ax, az] = toWorld(r.i, r.p, 16, 15), [bx, bz] = toWorld(r.i, r.p, 44, 45);
        g.fillStyle = 'rgba(100,116,139,0.28)';
        g.fillRect(Math.min(ax, bx), Math.min(az, bz), Math.abs(bx - ax), Math.abs(bz - az));
        const [cx, cz] = toWorld(r.i, r.p, 30, 15), [dx, dz] = toWorld(r.i, r.p, 30, 45);
        g.strokeStyle = 'rgba(71,85,105,0.7)';
        g.lineWidth = 0.4;
        g.beginPath();
        g.moveTo(cx, cz);
        g.lineTo(dx, dz);
        g.stroke();
      }
      g.strokeStyle = '#94a3b8';
      g.lineWidth = 1.2;
      for (const b of T.bumps) for (const u of [20, 30, 40]) {
        const [ax, az] = toWorld(b.i, b.p, u, 15), [bx, bz] = toWorld(b.i, b.p, u, 45);
        g.beginPath();
        g.moveTo(ax, az);
        g.lineTo(bx, bz);
        g.stroke();
      }
      g.strokeStyle = '#475569';
      g.lineWidth = 1;
      for (const r of rough) {
        g.beginPath();
        g.moveTo(r.x0, r.z0);
        g.lineTo(r.x1, r.z1);
        g.stroke();
      }
      g.fillStyle = '#ef4444';
      for (const q of T.boxes) g.fillRect(q.x0, q.z0, q.x1 - q.x0, q.z1 - q.z0);
      g.fillStyle = 'rgba(34,197,94,0.55)';
      for (const d of T.discs) {
        g.beginPath();
        g.arc(d.x, d.z, d.r, 0, 7);
        g.fill();
      }
      g.fillStyle = '#a1a1aa';
      g.strokeStyle = '#52525b';
      g.lineWidth = 0.4;
      g.beginPath();
      g.arc(can.x, can.z, can.r, 0, 7);
      g.fill();
      g.stroke();
      if (editing && cell >= 0) {
        const c = curCourse();
        g.strokeStyle = '#f97316';
        g.lineWidth = 1.2;
        g.strokeRect((cell % c.cols) * TILE + 0.6, Math.floor(cell / c.cols) * TILE + 0.6, TILE - 1.2, TILE - 1.2);
      }
    }
    if (rmaze()) {
      for (const v of st.rmaze.victims) {
        g.fillStyle = v.kind === 'cog' ? '#2563eb' : '#f59e0b';
        g.beginPath();
        g.arc(v.x + v.nx * 1.2, v.z + v.nz * 1.2, 1.6, 0, 7);
        g.fill();
      }
      g.fillStyle = '#ea580c';
      for (const k of rmMatch?.kits ?? []) g.fillRect(k.x - 1, k.z - 1, 2, 2);
    }
    if (maze() || rmaze()) {
      g.strokeStyle = '#475569';
      g.lineWidth = 1;
      for (const r of rough) {
        g.beginPath();
        g.moveTo(r.x0, r.z0);
        g.lineTo(r.x1, r.z1);
        g.stroke();
      }
      g.fillStyle = '#a16207';
      for (const b of mzBoxes) g.fillRect(b.x0, b.z0, b.x1 - b.x0, b.z1 - b.z0);
    }
    if (rline()) {
      // 올라간 타일 · 경사로(높이만큼 파랗게, 오르막 쪽 화살) · 시소(경첩 선) · 장애물(위에서 본 벽돌)
      const c = st.rline;
      c.tiles.forEach((t, i) => {
        if (!t) return;
        const x0 = (i % LCOLS) * LT, z0 = Math.floor(i / LCOLS) * LT;
        if (t.k === 'seesaw') {
          g.fillStyle = 'rgba(234,179,8,0.13)';
          g.fillRect(x0, z0, LT, LT);
          g.strokeStyle = 'rgba(161,98,7,0.75)';
          g.lineWidth = 0.6;
          g.setLineDash([1.5, 1]);
          const hz = t.ends[0] === 'E' || t.ends[0] === 'W';
          g.beginPath();
          if (hz) {
            g.moveTo(x0 + LT / 2, z0 + 2);
            g.lineTo(x0 + LT / 2, z0 + LT - 2);
          } else {
            g.moveTo(x0 + 2, z0 + LT / 2);
            g.lineTo(x0 + LT - 2, z0 + LT / 2);
          }
          g.stroke();
          g.setLineDash([]);
          return;
        }
        if (!t.el) return;
        if (t.k === 'ramp') {
          const [dx, dz] = { E: [1, 0], W: [-1, 0], N: [0, -1], S: [0, 1] }[t.ends[0]];
          // 높은 쪽으로 진해짐
          const up = (t.rise ?? 0) > 0;
          const hx = x0 + LT / 2 + (up ? -dx : dx) * LT / 2, hz2 = z0 + LT / 2 + (up ? -dz : dz) * LT / 2;
          const lx = x0 + LT / 2 + (up ? dx : -dx) * LT / 2, lz = z0 + LT / 2 + (up ? dz : -dz) * LT / 2;
          const gr = g.createLinearGradient(lx, lz, hx, hz2);
          gr.addColorStop(0, 'rgba(14,165,233,0.03)');
          gr.addColorStop(1, 'rgba(14,165,233,0.2)');
          g.fillStyle = gr;
        } else g.fillStyle = 'rgba(14,165,233,0.2)';
        g.fillRect(x0, z0, LT, LT);
      });
      g.fillStyle = '#b45309';
      for (const b of c.blocks) g.fillRect(b.x0, b.z0, b.x1 - b.x0, b.z1 - b.z0);
      if (c.zone) {
        g.fillStyle = '#64748b';
        for (const b of zBoxes) g.fillRect(b.x0, b.z0, b.x1 - b.x0, b.z1 - b.z0);
        balls.forEach((b) => {
          g.beginPath();
          g.arc(b.x, b.z, BALL_R, 0, Math.PI * 2);
          g.fillStyle = b.dead ? '#111827' : '#cbd5e1';
          g.fill();
          g.strokeStyle = b.dead ? '#000' : '#64748b';
          g.lineWidth = 0.4;
          g.stroke();
        });
      }
    }
    if (arena.walls) {
      g.strokeStyle = '#c8a97e';
      g.lineWidth = 1.5;
      g.strokeRect(0.75, 0.75, MAT_W - 1.5, MAT_D - 1.5);
    }
    if (trailN > 1) {
      const a = trailGeo.getAttribute('position') as THREE.BufferAttribute;
      g.strokeStyle = '#f97316';
      g.lineWidth = 0.4;
      g.beginPath();
      for (let i = 0; i < trailN; i++) (i ? g.lineTo : g.moveTo).call(g, a.getX(i), a.getZ(i));
      g.stroke();
    }
    if (vb.sensorKinds().includes('pixy')) {
      // Pixy2 가 보는 바닥(보라 테두리) · 선 추적 벡터(꼬리 → 머리 화살)
      const v = [viewPoint(pose, 0, PH - 1), viewPoint(pose, PW - 1, PH - 1), viewPoint(pose, PW - 1, 0), viewPoint(pose, 0, 0)];
      g.strokeStyle = 'rgba(147,51,234,0.6)';
      g.lineWidth = 0.35;
      g.beginPath();
      v.forEach((q, i) => (i ? g.lineTo(q.x, q.z) : g.moveTo(q.x, q.z)));
      g.closePath();
      g.stroke();
      if (pixySeen?.tail && pixySeen.head) {
        const t = viewPoint(pose, pixySeen.tail.x, pixySeen.tail.y), hd = viewPoint(pose, pixySeen.head.x, pixySeen.head.y);
        g.strokeStyle = '#9333ea';
        g.lineWidth = 0.7;
        g.beginPath();
        g.moveTo(t.x, t.z);
        g.lineTo(hd.x, hd.z);
        g.stroke();
        g.fillStyle = pixySeen.n ? '#f59e0b' : '#9333ea';
        g.beginPath();
        g.arc(hd.x, hd.z, pixySeen.n ? 1.4 : 0.9, 0, 7);
        g.fill();
      }
    }
    g.save();
    g.translate(pose.x, pose.z);
    g.rotate(pose.h);
    if (sprite) g.drawImage(sprite.c, sprite.x0, sprite.z0, sprite.c.width / 10, sprite.c.height / 10);
    if (rescue() || zn()) {
      // 집게
      const f = robot.radius, w = jawOpen();
      g.fillStyle = '#334155';
      g.fillRect(f - 0.5, -6.5, 1, 13);
      g.fillRect(f, -w - 0.8, 7.5, 0.8);
      g.fillRect(f, w, 7.5, 0.8);
    }
    vb.sensorKinds().forEach((kd, port) => {
      if (kd !== 'color' && kd !== 'ultra' && kd !== 'ir') return;
      const m = mountOf(port, kd);
      g.fillStyle = kd === 'color' ? '#ef4444' : '#0ea5e9';
      g.beginPath();
      g.arc(m.fwd, m.side, kd === 'color' ? 0.9 : 0.7, 0, 7);
      g.fill();
    });
    g.restore();
  };
  const stopAll = () => {
    vb.pixyFrame(null);
    cancelAnimationFrame(raf);
    ro.disconnect();
    ctl.dispose();
    renderer?.dispose();
    if (vb.world === link) vb.world = null;
  };
  raf = requestAnimationFrame(loop);

  // ── 단추 ──
  const sel = <T extends string>(label: string, opts: [T, string][], now: T, set: (v: T) => void) => {
    const el = h('select', { class: 'vb-kind', 'aria-label': label, title: label });
    for (const [v, t] of opts) {
      const o = h('option', { value: v }, t);
      if (v === now) o.selected = true;
      el.append(o);
    }
    el.addEventListener('change', () => set(el.value as T));
    return el;
  };
  const num = (label: string, now: number, set: (v: number) => void) => {
    const el = h('input', { type: 'number', step: '0.1', min: '1', max: '60', value: String(now), class: 'rw-num', 'aria-label': label, title: label }) as HTMLInputElement;
    el.addEventListener('change', () => {
      const v = Number(el.value);
      if (v > 0) {
        set(v);
        save();
      }
    });
    return el;
  };
  const check = (label: string, now: boolean, set: (v: boolean) => void) => {
    const el = h('input', { type: 'checkbox' }) as HTMLInputElement;
    el.checked = now;
    el.addEventListener('change', () => {
      set(el.checked);
      save();
    });
    return h('label', { class: 'rw-check' }, el, ' ' + label);
  };
  const btn = (t: string, title: string, f: () => void) => {
    const b = h('button', { type: 'button', class: 'btn small', title }, t);
    b.addEventListener('click', f);
    return b;
  };

  const file = h('input', { type: 'file', accept: '.io,.ldr,.mpd', hidden: true }) as HTMLInputElement;
  file.addEventListener('change', async () => {
    const f = file.files?.[0];
    file.value = '';
    if (!f) return;
    try {
      const text = await modelText(f.name, new Uint8Array(await f.arrayBuffer()));
      await loadModel(f.name.replace(/\.[^.]+$/, ''), text);
    } catch (err) {
      info.textContent = L('파일을 읽지 못했어요: ', 'Could not read the file: ') + (err as Error).message;
    }
  });
  const pic = h('input', { type: 'file', accept: 'image/*', hidden: true }) as HTMLInputElement;
  pic.addEventListener('change', async () => {
    const f = pic.files?.[0];
    pic.value = '';
    if (!f) return;
    const img = await createImageBitmap(f);
    const c = document.createElement('canvas');
    c.width = MAT_W * PX;
    c.height = MAT_D * PX;
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    st.customMat = c;
    setMat('custom');
    matSel.value = 'custom';
    save();
  });
  const matSel = sel<MatKind>(L('매트', 'Mat'), [['line', L('매트: 검은 선 따라가기', 'Mat: follow the black line')], ['colors', L('매트: 색 칸', 'Mat: color squares')], ['blank', L('매트: 빈 바닥', 'Mat: empty floor')], ['rescue', L('매트: 레스큐 경기장', 'Mat: rescue field')], ['maze', L('매트: 메이즈 경기장', 'Mat: maze field')], ['rline', L('매트: 레스큐 라인 (로보컵 주니어)', 'Mat: Rescue Line (RoboCupJunior)')], ['rmaze', L('매트: 레스큐 메이즈 (로보컵 주니어)', 'Mat: Rescue Maze (RoboCupJunior)')], ['custom', L('매트: 내 그림…', 'Mat: my picture…')]], S.mat, (v) => {
    if (v === 'custom' && !st.customMat) pic.click();
    setMat(v);
    if (!vb.isRunning) {
      S.start = startFor(v);
      pose = { ...S.start };
      clearTrail();
    }
    showEdit();
    save();
  });
  // ── 레스큐: 채점판 · 코스 꾸미기 ──
  let editing = false;
  let cell = -1;
  const clearTrail = () => {
    trailN = 0;
    trailGeo.setDrawRange(0, 0);
  };
  const selMesh = new THREE.LineLoop(
    new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0.6, 0, 0.6), new THREE.Vector3(TILE - 0.6, 0, 0.6), new THREE.Vector3(TILE - 0.6, 0, TILE - 0.6), new THREE.Vector3(0.6, 0, TILE - 0.6)]),
    new THREE.LineBasicMaterial({ color: 0xf97316 }),
  );
  selMesh.visible = false;
  scene.add(selMesh);
  const moveSel = () => {
    if (cell < 0) return;
    const c = curCourse();
    selMesh.position.set((cell % c.cols) * TILE, 0.4, Math.floor(cell / c.cols) * TILE);
  };
  const mmss = (ms: number, cap = MATCH_MS) => {
    const t = Math.floor(Math.min(ms, cap) / 1000);
    return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
  };
  const scoreTxt = h('span', { class: 'rw-score' });
  let lastScore = '';
  let wasRunning = false;
  const FOUL: Record<Foul, [string, string]> = {
    line: ['선 이탈 — 이 방 점수 없음', 'Left the line: no points for this room'],
    gate: ['출입문 기둥에 닿음 — 처음 자리부터 재출발', 'Touched the gate: restart from the start'],
    ramp: ['언덕 밖으로 떨어짐 — 이 방 점수 없음', 'Fell off the ramp: no points for this room'],
    out: ['바퀴가 경기장 밖으로 나감', 'A wheel left the field'],
  };
  const showBoard = () => {
    if (!match) return;
    const n = Math.max(0, match.order.length - 1);
    const rooms = match.roomPoints(bottleHome);
    const total = rooms + (match.rescued ? 10 : 0);
    let t = L(
      `⏱ ${mmss(match.time)} / 3:00 · 통과한 방 ${rooms / 10}/${n} (${rooms}점) · 구조 ${match.rescued ? '✔ 10점' : '–'} · 합계 ${total}점${match.restarts ? ` · 재출발 ${match.restarts}번` : ''} · 🎲 조난자 x${dice[0]} y${dice[1]}`,
      `⏱ ${mmss(match.time)} / 3:00 · rooms passed ${rooms / 10}/${n} (${rooms} pts) · rescue ${match.rescued ? '✔ 10 pts' : '–'} · total ${total} pts${match.restarts ? ` · restarts ${match.restarts}` : ''} · 🎲 victim x${dice[0]} y${dice[1]}`,
    );
    if (match.done) t += L(' · 🎉 구조 완료 — 경기 끝 (🏁 새 경기)', ' · 🎉 Rescued: match over (🏁 New match)');
    else if (match.over) t += L(' · ⏰ 시간 끝', ' · ⏰ Time is up');
    else if (match.foul) t += ' · ⚠️ ' + L(...FOUL[match.foul]) + (vb.isRunning ? '' : L(' — 다시 실행하면 재출발(시간은 이어짐)', ': run again to restart (the clock keeps going)'));
    if (t !== lastScore) scoreTxt.textContent = lastScore = t;
  };
  const refreshCourse = () => {
    setMat('rescue');
    S.start = rescueStart(curCourse());
    if (!vb.isRunning) pose = { ...S.start };
    clearTrail();
    cell = Math.min(cell, curCourse().tiles.length - 1);
    moveSel();
    showEdit();
    save();
  };
  const courseSel = sel<string>(L('코스', 'Course'), [...COURSES.map((c): [string, string] => [c.id, L(c.ko, c.en)]), ['my', L('내 코스', 'My course')]], S.course, (v) => {
    if (vb.isRunning) {
      courseSel.value = S.course;
      return;
    }
    if (v === 'my' && !st.myCourse) {
      st.myCourse = JSON.parse(JSON.stringify(curCourse()));
      saveCourse();
    }
    S.course = v;
    refreshCourse();
  });
  const board = h('div', { class: 'rw-bar rw-board' },
    scoreTxt,
    btn(L('🏁 새 경기', '🏁 New match'), L('시간 · 점수를 처음으로, 조난자를 새로 놓기', 'Reset time and score, place the victim again'), () => {
      if (vb.isRunning) return;
      // 레스큐 베이직 12장 — 경기마다 가운데 열 장을 새로 섞음
      if (S.course === 'rb') {
        const c = COURSES.find((x) => x.id === 'rb')!;
        c.c = rbCourse();
        refreshCourse();
      }
      newMatch();
      pose = { ...S.start };
      clearTrail();
    }),
    btn(L('🎲 조난자 다시 놓기', '🎲 Move the victim'), L('주사위로 조난자 자리를 새로', 'Roll the dice for a new victim spot'), () => {
      if (!vb.isRunning) placeCan();
    }),
    check(L('심판 (선 이탈 · 출입문 접촉이면 멈춤)', 'Referee (stop when leaving the line or touching the gate)'), S.judge, (v) => (S.judge = v)),
    sel<Saved['rough']>(L('요철', 'Bumps'), [['none', L('요철 없음', 'No bumps')], ['square', L('요철 4개 (선과 직각)', '4 bumps (square to the line)')], ['mixed', L('요철 6개 (45° 섞어서)', '6 bumps (some at 45°)')]], S.rough, (v) => {
      S.rough = v;
      save();
      if (!vb.isRunning && rescue()) {
        makeRough();
        buildRough();
      }
    }),
  );
  // ── 메이즈: 채점판 ──
  const mzScore = h('span', { class: 'rw-score' });
  let mzLast = '';
  const showMazeBoard = () => {
    if (!mzMatch) return;
    const m = mzMatch;
    const ok = (b: boolean) => (b ? '✔' : '–');
    let t = L(
      `⏱ ${mmss(m.time)} / 3:00 · 검정 칸 D ${ok(m.black)} · 빨강 칸 F ${ok(m.red)} · 탈출 ${m.escaped ? '✔ 70점' : '–'}${m.all ? ' · 미션 모두 +50' : ''}${m.bonus ? ` · 시간 +${m.bonus}` : ''} · 합계 ${m.total}점`,
      `⏱ ${mmss(m.time)} / 3:00 · black tile D ${ok(m.black)} · red tile F ${ok(m.red)} · escape ${m.escaped ? '✔ 70 pts' : '–'}${m.all ? ' · all missions +50' : ''}${m.bonus ? ` · time +${m.bonus}` : ''} · total ${m.total} pts`,
    );
    if (m.escaped) t += L(' · 🎉 탈출 — 경기 끝 (🏁 새 경기 = 새 미로)', ' · 🎉 Escaped: match over (🏁 New match = new maze)');
    else if (m.over) t += L(' · ⏰ 시간 끝', ' · ⏰ Time is up');
    if (t !== mzLast) mzScore.textContent = mzLast = t;
  };
  const mzBoard = h('div', { class: 'rw-bar rw-board' },
    mzScore,
    btn(L('🏁 새 경기', '🏁 New match'), L('새 미로를 만들고 시간 · 점수를 처음으로', 'Make a new maze and reset time and score'), () => {
      if (vb.isRunning) return;
      st.maze = makeMaze();
      setMat('maze');
      S.start = startFor('maze');
      pose = { ...S.start };
      clearTrail();
      save();
    }),
    sel<Saved['rough']>(L('요철', 'Bumps'), [['none', L('요철 없음', 'No bumps')], ['square', L('요철 4개 (길과 직각)', '4 bumps (square to the path)')], ['mixed', L('요철 6개 (45° 섞어서)', '6 bumps (some at 45°)')]], S.rough, (v) => {
      S.rough = v;
      save();
      if (!vb.isRunning && maze()) {
        makeRough();
        buildRough();
      }
    }),
  );
  // ── 레스큐 메이즈: 채점판 ──
  const rmScore = h('span', { class: 'rw-score' });
  const rmNotes = h('span', { class: 'rw-score muted' });
  let rmLast = '';
  const showRMazeBoard = () => {
    if (!rmMatch) return;
    const m = rmMatch;
    const vs = st.rmaze.victims;
    let t = L(
      `⏱ ${mmss(m.time, RMATCH_MS)} / ${mmss(RMATCH_MS, RMATCH_MS)} · 피해자 ${m.found.size}/${vs.length} · 키트 ${m.kitCount} · 체크포인트 ${m.checkpoints.size} · 파랑 ${m.blues.size} · 과속방지턱 ${m.bumpsDone.size} · 경사로 ${m.rampsDone.size} · 계단 ${m.stairsDone.size} · 잘못 찾음 ${m.misids} · 진행 실패 ${m.lops} · 합계 ${m.total}점`,
      `⏱ ${mmss(m.time, RMATCH_MS)} / ${mmss(RMATCH_MS, RMATCH_MS)} · victims ${m.found.size}/${vs.length} · kits ${m.kitCount} · checkpoints ${m.checkpoints.size} · blue ${m.blues.size} · bumps ${m.bumpsDone.size} · ramps ${m.rampsDone.size} · stairs ${m.stairsDone.size} · misidentified ${m.misids} · LoP ${m.lops} · total ${m.total} pts`,
    );
    if (m.exited) t += L(` · 🏁 탈출 보너스 +${m.exitBonus} · 신뢰 보너스 +${m.reliability} — 경기 끝`, ` · 🏁 exit bonus +${m.exitBonus} · reliability +${m.reliability}: match over`);
    else if (m.over) t += L(` · 경기 끝 (신뢰 보너스 +${m.reliability})`, ` · match over (reliability +${m.reliability})`);
    if (m.fail) t += m.fail === 'black' ? L(' · ⛔ 검정 타일에 들어감 — 진행 실패, 다시 실행하면 마지막 체크포인트에서', ' · ⛔ Entered a black tile: lack of progress, run again to restart from the last checkpoint') : L(' · ⛔ 파랑 타일에서 5초 멈추지 않음 — 진행 실패, 다시 실행하면 마지막 체크포인트에서', ' · ⛔ Did not stop 5 s on the blue tile: lack of progress, run again to restart from the last checkpoint');
    if (t !== rmLast) {
      rmScore.textContent = rmLast = t;
      rmNotes.textContent = m.notes.slice(-3).join(' · ');
    }
  };
  const rmBoard = h('div', { class: 'rw-bar rw-board' },
    rmScore,
    btn(L('🏁 새 경기', '🏁 New match'), L('새 미로 · 색 타일 · 피해자를 만들고 시간 · 점수를 처음으로', 'Make a new maze, colored tiles and victims, and reset time and score'), () => {
      if (vb.isRunning) return;
      st.rmaze = makeRMaze();
      setMat('rmaze');
      S.start = startFor('rmaze');
      pose = { ...S.start };
      clearTrail();
      save();
    }),
    btn(L('👤 피해자 보기', '👤 Show victims'), L('피해자 자리 · 종류(연습용 답)', 'Where the victims are and what they are (for practice)'), () => {
      const lines = st.rmaze.victims.map((v, i) => `${i + 1}. (${v.c + 1}, ${v.r + 1}) ${v.side} · ${victimLabel(v, L)}${v.floating ? L(' · 떠 있는 타일', ' · floating tile') : ''}`);
      alert(lines.join('\n'));
    }),
    rmNotes,
  );
  // ── 레스큐 라인: 채점판 ──
  const lScore = h('span', { class: 'rw-score' });
  let lLast = '';
  const L_FAIL: Record<LFail, [string, string]> = {
    wrong: ['차례에 없는 타일로 감', 'Went onto a tile out of sequence'],
    out: ['경기장 밖으로 나감', 'Left the field'],
    lost: ['선을 잃고 코스 밖에 오래 있음', 'Lost the line and stayed off the course'],
    fall: ['올라간 타일 · 시소에서 떨어짐', 'Fell off a raised tile or the seesaw'],
  };
  const showLineBoard = () => {
    if (!lMatch) return;
    const m = lMatch;
    const n = m.goal;
    let t = L(
      `⏱ ${mmss(m.time)} / 8:00 · 타일 ${m.cur}/${n} · 방해 요소 ${m.hazardPts}/${m.hazardMax}점 · 타일 점수 ${m.tilePts}점${m.finished ? ` · 도착 보너스 ${m.exitBonus}점` : ''} · 합계 ${m.total}점 · 진행 실패 ${m.lop}번 · 이 구간 ${m.attempt}번째 시도`,
      `⏱ ${mmss(m.time)} / 8:00 · tile ${m.cur}/${n} · hazards ${m.hazardPts}/${m.hazardMax} pts · tile points ${m.tilePts}${m.finished ? ` · exit bonus ${m.exitBonus}` : ''} · total ${m.total} pts · lack of progress ${m.lop} · attempt ${m.attempt} of this section`,
    );
    if (m.c.zone) {
      t += L(
        ` · 구조 구역: 살아 있는 조난자 ${m.live}/2 · 죽은 조난자 ${m.dead ? 1 : 0}/1 · 배율 ×${m.multiplier.toFixed(2)}${m.zoneExit ? ' · 구역 나감 30점' : ''}`,
        ` · Evacuation zone: live victims ${m.live}/2 · dead victim ${m.dead ? 1 : 0}/1 · multiplier ×${m.multiplier.toFixed(2)}${m.zoneExit ? ' · exited the zone 30 pts' : ''}`,
      );
      if (zNote) t += ' · ' + zNote;
    }
    if (m.finished) t += L(' · 🎉 도착 — 경기 끝 (🏁 새 경기 = 새 코스)', ' · 🎉 Reached the goal: game over (🏁 New match = new course)');
    else if (m.over) t += L(' · ⏰ 시간 끝', ' · ⏰ Time is up');
    else if (lFail) t += ' · ⚠️ ' + L(...L_FAIL[lFail]) + (vb.isRunning ? '' : L(' — 다시 실행하면 마지막 체크포인트부터', ': run again to restart from the last checkpoint'));
    if (t !== lLast) lScore.textContent = lLast = t;
  };
  const lBoard = h('div', { class: 'rw-bar rw-board' },
    lScore,
    btn(L('🏁 새 경기', '🏁 New match'), L('새 코스를 만들고 시간 · 점수를 처음으로', 'Make a new course and reset time and score'), () => {
      if (vb.isRunning) return;
      st.rline = makeLineCourse(S.lstage ?? 2);
      setMat('rline');
      S.start = startFor('rline');
      pose = { ...S.start };
      clearTrail();
      save();
    }),
    sel<string>(L('단계', 'Stage'), [['1', L('1단계: 선 · 교차로 · 끊긴 선', 'Stage 1: line, intersections, gaps')], ['2', L('2단계: + 장애물 · 경사로 · 시소 · 과속방지턱 · 잔해', 'Stage 2: + obstacle, ramps, seesaw, speed bumps, debris')], ['3', L('3단계: + 구조 구역(조난자 · 대피 지점)', 'Stage 3: + evacuation zone (victims, evacuation points)')]], String(S.lstage ?? 2), (v) => {
      S.lstage = Number(v);
      save();
      if (vb.isRunning) return;
      st.rline = makeLineCourse(S.lstage);
      setMat('rline');
      S.start = startFor('rline');
      pose = { ...S.start };
      clearTrail();
    }),
    check(L('심판 (차례에 없는 선에 닿음 · 경기장 밖 · 떨어짐 · 코스 밖에 오래 있으면 진행 실패로 멈춤)', 'Referee (stop on touching a line out of sequence, leaving the field, falling, or staying off the course)'), S.judge, (v) => (S.judge = v)),
  );
  // 코스 꾸미기
  const myC = () => st.myCourse!;
  const kindSel = sel<string>(L('타일', 'Tile'), [['', L('타일: 빈 칸', 'Tile: empty')], ...(Object.keys(KINDS) as TileKind[]).filter((k) => k !== 'gap').map((k): [string, string] => [k, L('타일: ' + KINDS[k].ko, 'Tile: ' + KINDS[k].en)])], '', (v) => {
    if (cell < 0) return;
    const old = myC().tiles[cell];
    myC().tiles[cell] = v ? { k: v as TileKind, r: old?.r ?? 0, ...(old?.f ? { f: true } : {}), ...(old?.ob && v !== 'victim' && (old.ob !== 'ramp' || v === 'box') ? { ob: old.ob } : {}) } : null;
    saveCourse();
    refreshCourse();
  });
  const obSel = sel<string>(L('장애물', 'Obstacle'), [['', L('장애물: 없음', 'Obstacle: none')], ...(Object.keys(OBSTACLES) as Obstacle[]).map((k): [string, string] => [k, L('장애물: ' + OBSTACLES[k].ko, 'Obstacle: ' + OBSTACLES[k].en)])], '', (v) => {
    const p = cell >= 0 ? myC().tiles[cell] : null;
    if (!p) return;
    // 언덕은 네모 타일 위에만 놓을 수 있음 — 다른 타일이면 고른 것을 되돌림
    if (v === 'ramp' && p.k !== 'box') {
      obSel.value = p.ob ?? '';
      return;
    }
    if (v && p.k !== 'victim') p.ob = v as Obstacle;
    else delete p.ob;
    saveCourse();
    refreshCourse();
  });
  const tweak = (f: (p: Place) => void) => () => {
    const p = cell >= 0 ? myC().tiles[cell] : null;
    if (!p) return;
    f(p);
    saveCourse();
    refreshCourse();
  };
  const resize = (cols: number, rows: number) => {
    const c = myC();
    const tiles: (Place | null)[] = [];
    for (let r = 0; r < rows; r++) for (let q = 0; q < cols; q++) tiles.push(r < c.rows && q < c.cols ? c.tiles[r * c.cols + q] : null);
    st.myCourse = { cols, rows, tiles };
    cell = -1;
    saveCourse();
    refreshCourse();
  };
  const colsSel = sel<string>(L('가로 타일 수', 'Tiles across'), [2, 3, 4, 5, 6].map((n): [string, string] => [String(n), L(`가로 ${n}`, `${n} across`)]), '3', (v) => resize(+v, myC().rows));
  const rowsSel = sel<string>(L('세로 타일 수', 'Tiles down'), [2, 3, 4, 5].map((n): [string, string] => [String(n), L(`세로 ${n}`, `${n} down`)]), '2', (v) => resize(myC().cols, +v));
  const editInfo = h('span', { class: 'rw-lab' });
  const tools = h('div', { class: 'rw-bar' },
    kindSel,
    btn(L('↻ 돌리기', '↻ Rotate'), L('고른 타일을 90° 돌리기', 'Rotate the chosen tile 90°'), tweak((p) => (p.r = (p.r + 1) % 4))),
    btn(L('⇋ 뒤집기', '⇋ Mirror'), L('고른 타일을 거울처럼 뒤집기', 'Mirror the chosen tile'), tweak((p) => (p.f = !p.f))),
    obSel, colsSel, rowsSel, editInfo);
  const editBtn = btn(L('✏️ 코스 꾸미기', '✏️ Edit course'), L('타일을 골라 내 코스를 만들기', 'Build your own course from tiles'), () => {
    if (vb.isRunning) return;
    if (editing) {
      editing = false;
      showEdit();
      return;
    }
    if (S.course !== 'my') {
      if (!st.myCourse || confirm(L('지금 코스를 바탕으로 내 코스를 새로 꾸밀까요?\n(취소 = 전에 만든 내 코스를 고치기)', 'Start your course from the current one?\n(Cancel = keep editing your earlier course)'))) {
        st.myCourse = JSON.parse(JSON.stringify(curCourse()));
        saveCourse();
      }
      S.course = 'my';
      courseSel.value = 'my';
      refreshCourse();
    }
    editing = true;
    showEdit();
  });
  const pickCell = (i: number) => {
    cell = i;
    moveSel();
    showEdit();
  };
  function showEdit() {
    const on = rescue() && editing;
    tools.hidden = !on;
    editBtn.textContent = editing ? L('✔ 꾸미기 끝', '✔ Done editing') : L('✏️ 코스 꾸미기', '✏️ Edit course');
    if (!on || !st.myCourse) return;
    const c = myC();
    const p = cell >= 0 ? c.tiles[cell] : null;
    kindSel.value = p?.k ?? '';
    obSel.value = p?.ob ?? '';
    colsSel.value = String(c.cols);
    rowsSel.value = String(c.rows);
    const o = courseOrder(c);
    const ok = o.length > 1 && c.tiles[o[o.length - 1]]?.k === 'victim';
    const starts = c.tiles.filter((t) => t?.k === 'start').length;
    editInfo.textContent = (cell < 0 ? L('매트에서 타일 칸을 누르세요. ', 'Click a tile spot on the mat. ') : '')
      + (starts !== 1 ? L('출발 타일을 하나 놓으세요.', 'Place one start tile.') : ok ? L(`✔ 출발부터 조난자 방까지 ${o.length}개 타일이 이어져요`, `✔ ${o.length} tiles connect from start to the rescue room`) : L(`출발부터 ${o.length}개 타일이 이어져요 — 조난자 방까지 이어 주세요`, `${o.length} tiles connect from the start; connect them to the rescue room`));
  }
  const editBar = h('div', { class: 'rw-bar' }, courseSel, editBtn);
  tools.hidden = true;
  board.hidden = editBar.hidden = !rescue();
  mzBoard.hidden = !maze();
  rmBoard.hidden = !rmaze();
  lBoard.hidden = !rline();

  const ports = 'ABCDEF'.slice(0, vb.motorPorts ?? 4).split('').map((p, i): [string, string] => [String(i), p]);
  const trackIn = num(L('바퀴 사이 (cm)', 'Wheel spacing (cm)'), S.cfg.track, (v) => (S.cfg.track = v));

  // ⛶ 크게 보기 — 브라우저 전체 화면(안 되면 창 가득), 다시 누르거나 Esc 로 돌아옴
  const bigBtn = btn('⛶', L('매트를 화면 가득 크게 (Esc 로 돌아옴)', 'Show the mat full screen (Esc to go back)'), () => setBig(!box.classList.contains('rw-big')));
  const bigRun = btn(L('▶ 실행', '▶ Run'), L('프로그램 실행 · 멈춤', 'Run or stop the program'), () => (vb.isRunning ? vb.stop() : vb.start()));
  bigRun.classList.add('rw-bigonly');
  const setBig = (on: boolean) => {
    if (on === box.classList.contains('rw-big')) return;
    box.classList.toggle('rw-big', on);
    document.documentElement.classList.toggle('rw-noscroll', on);
    bigBtn.textContent = on ? L('🗗 작게', '🗗 Smaller') : '⛶';
    if (on) {
      if (box.requestFullscreen) box.requestFullscreen().catch(() => undefined);
    } else if (document.fullscreenElement === box) document.exitFullscreen().catch(() => undefined);
    requestAnimationFrame(size);
  };
  document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement && box.classList.contains('rw-big')) setBig(false);
    else requestAnimationFrame(size);
  });
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && box.classList.contains('rw-big')) setBig(false);
  };
  document.addEventListener('keydown', onKey);
  window.addEventListener('resize', () => box.classList.contains('rw-big') && size());
  box.append(
    h('div', { class: 'rw-head' },
      h('span', { class: 'rw-tools rw-left' }, matSel, flat ? h('span', { class: 'rw-lab', title: L('이 브라우저는 3D 를 못 써서 위에서 본 그림으로 보여요', 'This browser cannot show 3D, so it shows a top view') }, L('위에서 본 그림', 'Top view')) : sel(L('보기', 'View'), [['angle', L('보기: 비스듬히', 'View: angled')], ['top', L('보기: 위에서', 'View: from above')], ['follow', L('보기: 따라가기', 'View: follow')]], S.view, setView)),
      h('span', { class: 'rw-tools' },
        bigRun,
        bigBtn,
        btn('✕', L('매트 닫기', 'Close the mat'), () => {
          setBig(false);
          stopAll();
          close();
        }))),
    editBar,
    tools,
    wrap,
    board,
    mzBoard,
    rmBoard,
    lBoard,
    h('details', { class: 'rw-set' },
      h('summary', {}, L('⚙ 로봇 · 바퀴 · 출발 자리 설정', '⚙ Robot, wheels and start spot')),
    h('div', { class: 'rw-bar' },
      btn(L('📂 모형 넣기 (.io)', '📂 Load a model (.io)'), L('BrickLink Studio .io · LDraw .ldr · .mpd', 'BrickLink Studio .io, LDraw .ldr or .mpd'), () => file.click()),
      btn(L('🚑 레스큐 베이직 (라지모터)', '🚑 Rescue Basic (large motors)'), L('스파이크 프라임 레스큐 베이직 Ver.라지모터 조립도의 로봇 — A · B 바퀴, C 우리, D · E 컬러, F 거리', 'The SPIKE Prime Rescue Basic (large motors) build: A and B wheels, C cage, D and E color, F distance'), () => usePreset('rescue-large')),
      btn(L('기본 로봇', 'Basic robot'), L('단순한 바퀴 로봇으로', 'Use a simple wheeled robot'), () => {
        st.model = null;
        localStorage.removeItem('ev3.world.model');
        localStorage.removeItem(PRESET_KEY);
        setRobot(basicRobot(vb.sensorKinds()));
        S.cfg.track = 13.2;
        trackIn.value = '13.2';
        save();
        info.textContent = L('기본 로봇 — 바퀴 지름 5.6 cm · 사이 13.2 cm', 'Basic robot: wheels 5.6 cm, 13.2 cm apart');
      }),
      check(L('벽', 'Walls'), S.walls, (v) => {
        S.walls = v;
        syncArena();
      }),
      check(L('상자', 'Box'), S.box, (v) => {
        S.box = v;
        syncArena();
      }),
      file, pic),
    h('div', { class: 'rw-bar' },
      h('span', { class: 'rw-lab' }, L('바퀴 모터 왼쪽', 'Wheel motors: left')),
      sel(L('왼쪽 바퀴 모터', 'Left wheel motor'), ports, String(S.cfg.left), (v) => {
        S.cfg.left = +v;
        keepWheels();
        save();
      }),
      h('span', { class: 'rw-lab' }, L('오른쪽', 'right')),
      sel(L('오른쪽 바퀴 모터', 'Right wheel motor'), ports, String(S.cfg.right), (v) => {
        S.cfg.right = +v;
        keepWheels();
        save();
      }),
      h('span', { class: 'rw-lab' }, L('바퀴 지름', 'Wheel diameter')),
      num(L('바퀴 지름 (cm)', 'Wheel diameter (cm)'), S.cfg.wheel, (v) => (S.cfg.wheel = v)),
      h('span', { class: 'rw-lab' }, L('사이', 'spacing')),
      trackIn,
      h('span', { class: 'rw-lab' }, 'cm'),
      check(L('모터 방향 거꾸로', 'Motors reversed'), S.cfg.dir === -1, (v) => (S.cfg.dir = v ? -1 : 1)),
      btn(L('앞뒤 바꾸기', 'Flip front/back'), L('모형의 앞쪽이 반대일 때', 'When the model faces the wrong way'), () => {
        S.flip = !S.flip;
        save();
        if (st.model) void loadModel(st.model.name, st.model.text);
      }),
    ),
    h('div', { class: 'rw-bar' },
      h('span', { class: 'rw-lab' }, L('놓기: 실행 전에 매트를 누르면 그 자리로', 'Place: click the mat before running')),
      btn('⟲', L('왼쪽으로 15° 돌리기', 'Turn 15° left'), () => turn(-15)),
      btn('⟳', L('오른쪽으로 15° 돌리기', 'Turn 15° right'), () => turn(15)),
      btn(L('처음 자리', 'Start spot'), L('매트의 처음 자리로', 'Back to the mat start spot'), () => {
        if (vb.isRunning) return;
        S.start = startFor(S.mat);
        pose = { ...S.start };
        save();
      }),
    ),
      info,
      note,
    ),
  );
  note.append(L('컬러 · 초음파 · 자이로 · 터치 · 적외선(거리) 센서는 매트에서 값을 읽어요. 팔 같은 다른 모터는 움직이지 않지만, 레스큐 매트에서는 바퀴가 아닌 첫 모터(보통 A)가 집게예요 — + 방향으로 60° 넘게 돌리면 닫혀서 바로 앞의 캔을 잡고, 30° 아래로 되돌리면 놓아요. 레스큐 경기장: 둘레에 벽이 없는 개방형, 타일 60 cm, 출입문 안쪽 19 cm, 조난자는 내용물이 든 코코팜 캔(지름 5.3 cm · 높이 13 cm), 집게로 잡거나 로봇 몸으로 밀어서 초록 칸에 넣어요(언덕 · 과속방지턱은 모양만). 빨강 · 파랑 표시의 뜻은 대회 규칙서를 따라 프로그램하세요. 메이즈 경기장: 25 cm 칸 6 × 4, 벽 높이 15 cm, 길 폭 24 cm, 경기마다 새 미로 — 초음파가 둘이면 앞 · 오른쪽, 셋이면 왼쪽 · 앞 · 오른쪽을 봐요(낮은 포트부터). 레스큐 라인 경기장: 30 cm 타일, 경기마다 새 코스 — 교차로 바로 앞 초록 표시(2.5 cm)는 그쪽으로 꺾으라는 뜻이고 양쪽 모두면 막다른 길, 도착 타일에 빨간 띠, CP 는 체크포인트(진행 실패면 거기서 다시). 2단계에는 장애물(높이 15 cm 벽돌, 초음파로 찾아 돌아가기 — 돌아가는 동안 코스 밖 8초까지는 봐줌), 경사로(10 cm 올라간 타일 · 그림에서 파란 칸), 시소(경첩을 지나면 반대로 기욺), 과속방지턱(높이 1 cm), 잔해(이쑤시개)가 나와요. 3단계는 경기장이 8 × 5 타일로 넓어지고 구조 구역(120 × 90 cm, 벽 10 cm)이 생겨요 — 입구에 은색 띠(컬러 센서 반사광이 흰 바닥보다 높음), 출구에 검은 띠, 구석 둘에 대피 지점(초록 · 빨강 직각삼각형, 빗변 벽 6 cm). 조난자 공(지름 4.5 cm)은 은색 둘(살아 있음) · 검정 하나(죽음) — 집게(바퀴 아닌 첫 모터, 보통 A)로 잡고, 팔(바퀴 아닌 둘째 모터, 보통 D)을 100° 넘게 올려 집게를 열면 로봇 위 바구니(3개)에 담겨요. 팔을 170° 넘게 올리면 바구니를 밀어 뒤로 쏟아요 — 빗변 벽(6 cm)에 뒤로 바짝 붙어 쏟아야 삼각형 안에 들어가 구조돼요. 로봇 몸과 집게도 벽에 막혀요. 살아 있는 둘은 초록, 죽은 하나는 둘 다음에 빨강에 넣을 때마다 점수 배율 ×1.4, 출구 띠로 나가면 30점. Pixy2 물체 신호: 1 은색 공 · 2 검정(공 · 출구 띠) · 3 초록 · 4 빨강 대피 지점(구역 안에서만, 가로 60°). Pixy2 를 달면 보라 테두리가 카메라가 보는 바닥, 보라 선이 선 추적 벡터(교차로면 끝이 주황). 구석의 작은 창은 Pixy2 카메라 화면이에요 — 구역 밖에서는 바닥과 선 추적 화살, 구역 안에서는 물체 신호 네모(누르면 다른 구석으로). 레스큐 메이즈 경기장: 30 cm 타일 8 × 5, 벽 높이 12.5 cm, 경기마다 새 미로 — 검정 타일(들어가면 진행 실패) · 파랑 타일(5초 멈춤, 30점) · 은색 체크포인트(10점) · 과속방지턱(5점) · 경사로(오르막 · 올라간 타일 · 내리막, 지나면 10점) · 계단(가운데가 꼭대기, 10점) · 장애물(높이 16 cm 상자). 벽으로 둘러싼 2 × 2 위험 구역은 입구 안쪽 타일이 빨강이고, 안에 잔해(이쑤시개) · 높이 2 cm 과속방지턱 · 장애물이 있어요. 벽의 피해자는 스마일(슬픔 = 다침 · 무표정 = 안정 · 웃음 = 다치지 않음)과 동심원(고리 다섯 색의 합 2 다침 · 1 안정 · 0 다치지 않음 — 검정 −2 · 빨강 −1 · 노랑 0 · 초록 1 · 파랑 2). 피해자 앞 15 cm 안에서 멈춰 불빛(빨강 · 주황 — 초록은 늘 켜진 불이라 신호가 아님)을 0.5초 켜고 0.5초 끄기를 5초 하면 찾음, 그 뒤 바퀴 아닌 첫 모터(보통 A)를 + 로 90° 돌릴 때마다 구조 키트 하나가 로봇 오른쪽에 떨어져요(다침 2개 · 안정 1개). OpenMV 의 cam.victim( ) 은 낮은 포트 것이 오른쪽, 다음 것이 왼쪽 벽을 봐요(25 cm · 가로 70°) — 구석의 초록 테두리 창이 OpenMV 카메라 화면이에요(찾으면 노란 네모). 벽만 따라가서는 못 가는 \'떠 있는 타일\' 은 점수 3배, 출발 타일에서 불을 켠 채 5초 멈추면 탈출 보너스. 부품 모양: ', 'Color, ultrasonic, gyro, touch and infrared (distance) sensors read the mat. Other motors (arms) do not move, but on the rescue mat the first non-wheel motor (usually A) is a gripper: turn it more than 60° in the + direction to close it on the can right in front, and back below 30° to let go. Rescue field: open (no walls round it), 60 cm tiles, gates 19 cm wide inside; the victim is a full Coco Palm can (5.3 cm wide, 13 cm tall); grab it or push it into the green area with the robot body (ramps and bumps are only shapes). Program the red and blue marks as the rulebook says. Maze field: 6 × 4 cells of 25 cm, 15 cm walls, 24 cm paths, a new maze every match; with two ultrasonic sensors they face front and right, with three left, front and right (lowest port first). Rescue Line field: 30 cm tiles, a new course every match; a green marker (2.5 cm) just before an intersection means turn that way, green on both sides is a dead end, the goal tile has a red strip, and CP marks a checkpoint (restart there after a lack of progress). Stage 2 adds an obstacle (a 15 cm brick; find it with an ultrasonic sensor and go round it, and up to 8 s off the course is allowed while you do), ramps (tiles raised 10 cm, blue in the picture), a seesaw (it tips once you pass the hinge), speed bumps (1 cm high) and debris (toothpicks). Stage 3 widens the field to 8 × 5 tiles and adds the evacuation zone (120 × 90 cm, 10 cm walls): a silver strip at the entrance (brighter than the white floor for a color sensor), a black strip at the exit and two evacuation points in corners (green and red right triangles with a 6 cm wall on the long side). The victims are 4.5 cm balls, two silver (alive) and one black (dead): grab one with the gripper (first non-wheel motor, usually A), raise the arm (second non-wheel motor, usually D) past 100° and open the gripper to drop it into the basket on top (holds 3). Raise the arm past 170° and it tips the basket out backwards: back right up to the 6 cm triangle wall first so the balls land inside the triangle. The robot body and the gripper are stopped by walls. Each live victim in green, and the dead one in red after both live ones, multiplies the score by 1.4; leaving over the exit strip gives 30 points. Pixy2 colour signatures: 1 silver ball, 2 black (ball and exit strip), 3 green and 4 red evacuation point (inside the zone only, 60° wide). With a Pixy2, the purple outline is the floor the camera sees and the purple line is its line tracking vector (orange tip at an intersection). The small window in the corner is the Pixy2 camera view: the floor and the line vector outside the zone, signature boxes inside it (click it to move it to another corner). Rescue Maze field: 8 × 5 tiles of 30 cm, 12.5 cm walls, a new maze every match, with a black tile (entering it is a lack of progress), a blue tile (stop 5 s, 30 points), silver checkpoints (10 points), speed bumps (5 points), a ramp (up, a raised tile, down: 10 points each once crossed), stairs (peaked in the middle, 10 points) and an obstacle (a 16 cm box). The 2 × 2 hazard zone is walled in, its entrance tile is red, and inside are debris (toothpicks), a 2 cm speed bump and the obstacle. Victims on the walls are smileys (sad = harmed, straight = stable, smiling = unharmed) and ring targets (the five ring colours add up to 2 harmed, 1 stable, 0 unharmed: black -2, red -1, yellow 0, green 1, blue 2). Stop within 15 cm of a victim and blink the light (red or orange; green is the normal running light and does not count) 0.5 s on and 0.5 s off for 5 s to identify it, then each time the first non-wheel motor (usually A) turns 90° in the + direction, a rescue kit drops on the robot\'s right (2 for harmed, 1 for stable). OpenMV cam.victim( ) on the lower port looks at the right wall and the next one at the left (25 cm, 70° wide); the green-framed window in the corner is the OpenMV camera view (a yellow box when it finds one). Floating tiles, which wall following never reaches, score 3 times; stopping 5 s on the start tile with the light on gives the exit bonus. Part shapes: '),
    h('a', { href: 'https://www.ldraw.org/', target: '_blank', rel: 'noopener' }, 'LDraw.org'), ' (CC BY 2.0)');
  info.textContent = L('기본 로봇이에요. 📂 모형 넣기로 Studio 모형을 넣어 보세요.', 'This is the basic robot. Use 📂 Load a model to bring in a Studio model.');
  size();
  const wantRobot = takeWorldRobot();
  if (wantRobot && PRESETS[wantRobot]) usePreset(wantRobot);
  else if (st.model) void loadModel(st.model.name, st.model.text);
  else {
    const p = localStorage.getItem(PRESET_KEY);
    if (p && PRESETS[p]) usePreset(p);
  }
  // 열려 있는 동안 프로그램이 다른 매트 · 로봇을 고르면(스파이크 예제 넣기) 그대로
  const onWant = () => {
    if (!box.isConnected) return window.removeEventListener('rw-want', onWant);
    const m = takeWorldMat(), r = takeWorldRobot();
    if (r && PRESETS[r]) usePreset(r);
    if (m && m in START && m !== 'custom' && m !== S.mat) {
      matSel.value = m;
      matSel.dispatchEvent(new Event('change'));
    }
  };
  window.addEventListener('rw-want', onWant);
}
