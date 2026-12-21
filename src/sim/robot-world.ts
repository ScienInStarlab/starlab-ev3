// 3D 로봇 · 매트 — 가상 브릭 아래에 열림. BrickLink Studio(.io) · LDraw(.ldr · .mpd) 모형을 받아
// 바퀴 두 개 로봇으로 매트 위를 움직이고, 컬러 · 초음파 · 자이로 · 터치 · 적외선 값을 매트에서 읽는다.
// 부품 모양은 LDraw.org 부품 라이브러리(CC BY 2.0)를 그때그때 받아 씀 — 저장소에는 넣지 않음.
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { LDrawLoader } from 'three/examples/jsm/loaders/LDrawLoader.js';
import { LDrawConditionalLineMaterial } from 'three/examples/jsm/materials/LDrawConditionalLineMaterial.js';
import { h } from '../ui/dom';
import { L } from '../i18n';
import type { SensorKind, VirtualBrick, WorldLink } from './virtual-brick';
import { modelText, flattenParts } from './io-file';
import { drive, sense, type Arena, type Box, type DriveCfg, type Kind, type Mount, type Pose } from './drive';

const LDRAW = 'https://cdn.jsdelivr.net/gh/gkjohnson/ldraw-parts-library@master/complete/ldraw/';
const MAT_W = 180;
const MAT_D = 120;
const PX = 10; // 매트 그림 1 cm = 10 px
const SENSOR_PART: Record<string, Kind> = { '95650.dat': 'color', '95652.dat': 'ultra', '95648.dat': 'touch', '99380.dat': 'gyro', '95654.dat': 'ir' };
const DEFAULT_MOUNT: Record<Kind, Mount> = { color: { fwd: 8, side: 0 }, ultra: { fwd: 9, side: 0 }, touch: { fwd: 10, side: 0 }, gyro: { fwd: 0, side: 0 }, ir: { fwd: 9, side: 0 } };

type MatKind = 'line' | 'blank' | 'colors' | 'custom';
interface Saved {
  mat: MatKind;
  walls: boolean;
  box: boolean;
  cfg: DriveCfg;
  start: Pose;
  flip: boolean;
  view: 'angle' | 'top' | 'follow';
}
const START: Record<MatKind, Pose> = {
  line: { x: 70, z: 100, h: 0 },
  blank: { x: 30, z: 60, h: 0 },
  colors: { x: 20, z: 60, h: 0 },
  custom: { x: 30, z: 60, h: 0 },
};

function loadSaved(): Saved {
  const d: Saved = { mat: 'line', walls: true, box: false, cfg: { wheel: 5.6, track: 12, left: 1, right: 2, dir: 1, radius: 9 }, start: START.line, flip: false, view: 'angle' };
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
};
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
  if (kind === 'custom' && st.customMat) return st.customMat;
  const c = document.createElement('canvas');
  c.width = MAT_W * PX;
  c.height = MAT_D * PX;
  const g = c.getContext('2d')!;
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, c.width, c.height);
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
    const m = DEFAULT_MOUNT[k];
    mounts[k] = [m];
    if (k === 'gyro') continue;
    const s = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.4, 2.4), mat(k === 'color' ? 0xdc2626 : k === 'ultra' ? 0x0ea5e9 : 0xf59e0b));
    s.position.set(m.fwd - 1, k === 'color' ? 1.8 : 5, m.side);
    g.add(s);
  }
  return { obj: g, mounts, track: 13.2, radius: 9, name: L('기본 로봇', 'Basic robot') };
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
  const motors = parts.filter((p) => p.file === '95658.dat');
  let axle: 'x' | 'z' = 'z';
  const c = box.getCenter(new THREE.Vector3());
  if (motors.length >= 2) {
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
  const radius = Math.max(4, Math.min(30, 0.5 * Math.hypot(rb.max.x - rb.min.x, width) * 0.85));
  return { obj: root, mounts, track: Math.max(6, Math.min(30, Math.round((width - 2.5) * 10) / 10)), radius, name };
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
export function mountWorld(box: HTMLElement, vb: VirtualBrick, close: () => void): void {
  const S = st.saved;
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
  for (const [x, z, w, d] of [[MAT_W / 2, -1, MAT_W + 4, 2], [MAT_W / 2, MAT_D + 1, MAT_W + 4, 2], [-1, MAT_D / 2, 2, MAT_D], [MAT_W + 1, MAT_D / 2, 2, MAT_D]]) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, 8, d), wallMat);
    m.position.set(x, 4, z);
    walls.add(m);
  }
  scene.add(walls);
  const OBST: Box = { x0: 140, z0: 50, x1: 160, z1: 70 };
  const obst = new THREE.Mesh(new THREE.BoxGeometry(20, 14, 20), new THREE.MeshStandardMaterial({ color: 0x8b5cf6, roughness: 0.7 }));
  obst.position.set(150, 7, 60);
  scene.add(obst);

  const arena: Arena = { w: MAT_W, d: MAT_D, walls: S.walls, boxes: [], color: sampler(matCanvas) };
  const syncArena = () => {
    arena.walls = S.walls;
    arena.boxes = S.box ? [OBST] : [];
    walls.visible = S.walls;
    obst.visible = S.box;
  };
  syncArena();
  const setMat = (k: MatKind) => {
    S.mat = k;
    matCanvas = drawMat(k);
    tex.image = matCanvas;
    tex.needsUpdate = true;
    arena.color = sampler(matCanvas);
  };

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
    return list[same.indexOf(port)] ?? list[0] ?? DEFAULT_MOUNT[kind];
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
  const place = () => {
    robotHolder.position.set(pose.x, 0, pose.z);
    robotHolder.rotation.y = -pose.h;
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

  // 링크
  const link: WorldLink = {
    reset() {
      pose = { ...S.start };
      h0 = pose.h;
      rate = 0;
      trailN = 0;
      trailGeo.setDrawRange(0, 0);
      addTrail(pose.x, pose.z);
    },
    step(dt, moved) {
      const before = pose.h;
      const r = drive(pose, S.cfg, arena, moved[S.cfg.left] ?? 0, moved[S.cfg.right] ?? 0);
      pose = r.pose;
      rate = dt > 0 ? (((pose.h - before) * 180) / Math.PI) * (1000 / dt) : 0;
      addTrail(pose.x, pose.z);
    },
    sense(port, kind, mode, k) {
      if (kind !== 'color' && kind !== 'ultra' && kind !== 'gyro' && kind !== 'touch' && kind !== 'ir') return undefined;
      return sense(arena, kind, mountOf(port, kind), { pose, h0, rate }, mode, k);
    },
  };
  vb.world = link;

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
    if (v === 'top') {
      cam.position.set(MAT_W / 2, 210, MAT_D / 2 + 0.01);
      ctl.target.set(MAT_W / 2, 0, MAT_D / 2);
    } else if (v === 'angle') {
      cam.position.set(MAT_W / 2, 120, MAT_D + 110);
      ctl.target.set(MAT_W / 2, 0, MAT_D / 2);
    }
    ctl.enabled = v !== 'follow';
    save();
  };
  setView(S.view);

  // 그리기
  const size = () => {
    const w = wrap.clientWidth || 600;
    if (flat) {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      flat.width = Math.round(w * dpr);
      flat.height = Math.round(((w * MAT_D) / MAT_W) * dpr);
      flat.style.width = w + 'px';
      flat.style.height = (w * MAT_D) / MAT_W + 'px';
      return;
    }
    const hh = Math.round(Math.min(520, Math.max(260, w * 0.62)));
    renderer!.setSize(w, hh);
    cam.aspect = w / hh;
    cam.updateProjectionMatrix();
  };
  const ro = new ResizeObserver(size);
  ro.observe(wrap);
  let raf = 0;
  const loop = () => {
    if (!wrap.isConnected && raf) {
      stopAll();
      return;
    }
    place();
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
    if (S.walls) {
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
    g.save();
    g.translate(pose.x, pose.z);
    g.rotate(pose.h);
    if (sprite) g.drawImage(sprite.c, sprite.x0, sprite.z0, sprite.c.width / 10, sprite.c.height / 10);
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
  const matSel = sel<MatKind>(L('매트', 'Mat'), [['line', L('매트: 검은 선 따라가기', 'Mat: follow the black line')], ['colors', L('매트: 색 칸', 'Mat: color squares')], ['blank', L('매트: 빈 바닥', 'Mat: empty floor')], ['custom', L('매트: 내 그림…', 'Mat: my picture…')]], S.mat, (v) => {
    if (v === 'custom' && !st.customMat) pic.click();
    setMat(v);
    if (!vb.isRunning) {
      S.start = { ...START[v] };
      pose = { ...S.start };
    }
    save();
  });
  const ports = (['A', 'B', 'C', 'D'] as const).map((p, i): [string, string] => [String(i), p]);
  const trackIn = num(L('바퀴 사이 (cm)', 'Wheel spacing (cm)'), S.cfg.track, (v) => (S.cfg.track = v));

  box.append(
    h('div', { class: 'rw-head' },
      h('h3', { class: 'vb-h' }, L('🤖 3D 로봇 · 매트', '🤖 3D robot and mat')),
      btn('✕', L('닫기', 'Close'), () => {
        stopAll();
        close();
      })),
    h('div', { class: 'rw-bar' },
      btn(L('📂 모형 넣기 (.io)', '📂 Load a model (.io)'), L('BrickLink Studio .io · LDraw .ldr · .mpd', 'BrickLink Studio .io, LDraw .ldr or .mpd'), () => file.click()),
      btn(L('기본 로봇', 'Basic robot'), L('단순한 바퀴 로봇으로', 'Use a simple wheeled robot'), () => {
        st.model = null;
        localStorage.removeItem('ev3.world.model');
        setRobot(basicRobot(vb.sensorKinds()));
        S.cfg.track = 13.2;
        trackIn.value = '13.2';
        save();
        info.textContent = L('기본 로봇 — 바퀴 지름 5.6 cm · 사이 13.2 cm', 'Basic robot: wheels 5.6 cm, 13.2 cm apart');
      }),
      matSel,
      check(L('벽', 'Walls'), S.walls, (v) => {
        S.walls = v;
        syncArena();
      }),
      check(L('상자', 'Box'), S.box, (v) => {
        S.box = v;
        syncArena();
      }),
      flat ? h('span', { class: 'rw-lab' }, L('위에서 본 그림 (이 브라우저는 3D 를 못 써요)', 'Top view (this browser cannot show 3D)')) : sel(L('보기', 'View'), [['angle', L('보기: 비스듬히', 'View: angled')], ['top', L('보기: 위에서', 'View: from above')], ['follow', L('보기: 따라가기', 'View: follow')]], S.view, setView),
      file, pic),
    wrap,
    h('div', { class: 'rw-bar' },
      h('span', { class: 'rw-lab' }, L('바퀴 모터 왼쪽', 'Wheel motors: left')),
      sel(L('왼쪽 바퀴 모터', 'Left wheel motor'), ports, String(S.cfg.left), (v) => {
        S.cfg.left = +v;
        save();
      }),
      h('span', { class: 'rw-lab' }, L('오른쪽', 'right')),
      sel(L('오른쪽 바퀴 모터', 'Right wheel motor'), ports, String(S.cfg.right), (v) => {
        S.cfg.right = +v;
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
        S.start = { ...START[S.mat] };
        pose = { ...S.start };
        save();
      }),
    ),
    info,
    note,
  );
  note.append(L('컬러 · 초음파 · 자이로 · 터치 · 적외선(거리) 센서는 매트에서 값을 읽어요. 팔 · 집게 같은 다른 모터는 움직이지 않아요. 부품 모양: ', 'Color, ultrasonic, gyro, touch and infrared (distance) sensors read the mat. Other motors (arms, grabbers) do not move. Part shapes: '),
    h('a', { href: 'https://www.ldraw.org/', target: '_blank', rel: 'noopener' }, 'LDraw.org'), ' (CC BY 2.0)');
  info.textContent = L('기본 로봇이에요. 📂 모형 넣기로 Studio 모형을 넣어 보세요.', 'This is the basic robot. Use 📂 Load a model to bring in a Studio model.');
  size();
  if (st.model) void loadModel(st.model.name, st.model.text);
}
