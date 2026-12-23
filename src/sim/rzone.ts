// 레스큐 라인 3단계 — 구조 구역의 벽 · 대피 지점 · 조난자 공 · Pixy2 물체 신호(순수 계산, 시험할 수 있게)
// 단위 cm · 방향 h 는 drive.ts 와 같음(앞 = (cos h, sin h), + 는 위에서 보아 시계 방향 = 오른쪽)
import { at, type Box, type Disc, type Pose } from './drive';
import { BALL_R, doorOf, inTri, inZone, LT, TRI, zoneRect, type LTri, type LZone } from './rline';

/** 구역 벽 두께(cm) — 구역 바깥쪽에 붙임 */
export const ZW = 1.2;

/** 구역 벽 — 네 변, 입구 · 출구 자리(타일 한 칸 30 cm)는 뚫음 */
export function zoneWalls(z: LZone): Box[] {
  const r = zoneRect(z);
  const doors = [doorOf(z.ent), doorOf(z.ext)];
  const out: Box[] = [];
  // 한 변을 문 자리만 빼고 나눔 — a0 ~ a1 은 그 변을 따라가는 좌표
  const side = (a0: number, a1: number, gaps: number[], mk: (u0: number, u1: number) => Box) => {
    let u = a0;
    for (const g of [...gaps].sort((p, q) => p - q)) {
      if (g - LT / 2 > u) out.push(mk(u, g - LT / 2));
      u = g + LT / 2;
    }
    if (u < a1) out.push(mk(u, a1));
  };
  const on = (s: 'N' | 'S' | 'E' | 'W') => doors.filter((d) => d.side === ({ N: 'S', S: 'N', E: 'W', W: 'E' } as const)[s]);
  // 위(N) 변 — 문은 구역 바깥 위쪽 타일에서 아래(S)로 들어옴
  side(r.x0 - ZW, r.x1 + ZW, on('N').map((d) => d.x), (u0, u1) => ({ x0: u0, z0: r.z0 - ZW, x1: u1, z1: r.z0 }));
  side(r.x0 - ZW, r.x1 + ZW, on('S').map((d) => d.x), (u0, u1) => ({ x0: u0, z0: r.z1, x1: u1, z1: r.z1 + ZW }));
  side(r.z0, r.z1, on('W').map((d) => d.z), (u0, u1) => ({ x0: r.x0 - ZW, z0: u0, x1: r.x0, z1: u1 }));
  side(r.z0, r.z1, on('E').map((d) => d.z), (u0, u1) => ({ x0: r.x1, z0: u0, x1: r.x1 + ZW, z1: u1 }));
  return out;
}

/** 대피 지점 빗변 벽(높이 6 cm) — 로봇 · 공이 넘지 못하게 작은 기둥으로 늘어놓음 */
export function triWall(t: LTri): Disc[] {
  const out: Disc[] = [];
  for (let s = 0; s <= TRI + 0.01; s += 1.5) out.push({ x: t.x + t.dx * s, z: t.z + t.dz * (TRI - s), r: 0.8 });
  return out;
}

/** 놓은 공이 들어갈 대피 지점 자리 — 집게 바로 앞에서 12 cm 안쪽까지 살펴 공 전체가 삼각형 안에 드는 첫 점(벽 너머로 떨어뜨림) */
export function dropSpot(p: Pose, radius: number, z: LZone, taken: { x: number; z: number }[] = []): { x: number; z: number; red: boolean } | null {
  let first: { x: number; z: number; red: boolean } | null = null;
  for (let t = 0; t <= 12; t += 0.5) {
    const q = at(p, { fwd: radius + BALL_R + 0.5 + t, side: 0 });
    for (const [tri, red] of [[z.green, false], [z.red, true]] as const) {
      if (!inTri(tri, q.x, q.z, BALL_R + 0.3)) continue;
      // 먼저 놓인 공과 겹치지 않게 — 안쪽으로 더 굴러감(빈자리가 없으면 처음 자리)
      if (!taken.some((b) => Math.hypot(b.x - q.x, b.z - q.z) < BALL_R * 2)) return { x: q.x, z: q.z, red };
      first ??= { x: q.x, z: q.z, red };
    }
  }
  return first;
}

/** 조난자 공 */
export interface Ball extends Disc {
  dead: boolean;
  /** 대피 지점에 놓음 — g 초록 · r 빨강 */
  saved?: 'g' | 'r';
}

/** Pixy2 물체 신호 — 1 은색(살아 있는 조난자) · 2 검정(죽은 조난자 · 출구 띠) · 3 초록 대피 지점 · 4 빨강 대피 지점 */
export interface Blob { sig: number; x: number; y: number; w: number; h: number }
/** 시야 — 가로 60°, 2 ~ 150 cm */
export const PIXY_FOV = 60;
const FOV = (PIXY_FOV * Math.PI) / 180;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, Math.round(v)));

/** 카메라(로봇 앞 fwd cm)에서 보이는 물체 — 구역 안에 있을 때만(벽 너머는 안 보임) */
export function zoneBlobs(z: LZone, p: Pose, fwd: number, balls: Ball[], held = -1): Blob[] {
  const cam = at(p, { fwd, side: 0 });
  if (!inZone(z, cam.x, cam.z)) return [];
  const rel = (x: number, y: number) => {
    const dx = x - cam.x, dz = y - cam.z;
    let a = Math.atan2(dz, dx) - p.h;
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return { a, d: Math.hypot(dx, dz) };
  };
  const px = (a: number) => clamp(127.5 + (a / (FOV / 2)) * 127.5, 0, 255);
  // 가까울수록 그림 아래(y 큼) — 카메라에서 2 cm 면 199, 6 cm 면 187
  const py = (d: number) => clamp(199 - (d - 2) * 3, 0, 199);
  const out: Blob[] = [];
  balls.forEach((b, i) => {
    if (b.saved || i === held) return;
    const { a, d } = rel(b.x, b.z);
    if (d < 2 || d > 150 || Math.abs(a) > FOV / 2) return;
    const w = clamp(((2 * Math.atan(b.r / d)) / FOV) * 255, 1, 255);
    out.push({ sig: b.dead ? 2 : 1, x: px(a), y: py(d), w, h: w });
  });
  // 대피 지점 — 무게 중심(구석에서 10 cm)
  for (const [t, sig] of [[z.green, 3], [z.red, 4]] as const) {
    const cx = t.x + (t.dx * TRI) / 3, cz = t.z + (t.dz * TRI) / 3;
    const { a, d } = rel(cx, cz);
    if (d < 4 || d > 150 || Math.abs(a) > FOV / 2) continue;
    const w = clamp(((2 * Math.atan(15 / d)) / FOV) * 255, 2, 255);
    out.push({ sig, x: px(a), y: py(d), w, h: clamp(w * 0.4, 1, 199) });
  }
  // 출구 검은 띠 — 넓고 납작하게(가로 = 두 끝이 보이는 각의 차)
  const o = doorOf(z.ext);
  const along = o.side === 'N' || o.side === 'S' ? [1, 0] : [0, 1];
  const e1 = rel(o.x - along[0] * 12.5, o.z - along[1] * 12.5), e2 = rel(o.x + along[0] * 12.5, o.z + along[1] * 12.5);
  const mid = rel(o.x, o.z);
  if (mid.d > 4 && mid.d < 150 && Math.abs(mid.a) < FOV / 2) {
    const w = clamp((Math.abs(e1.a - e2.a) / FOV) * 255, 2, 255);
    out.push({ sig: 2, x: px(mid.a), y: py(mid.d), w, h: clamp(120 / mid.d, 1, 30) });
  }
  return out;
}

/** 이 서명에서 가장 큰 것(없으면 null) — 서명 0 이면 모든 서명 */
export function largest(bl: Blob[], sig = 0): Blob | null {
  let best: Blob | null = null;
  for (const b of bl) if ((!sig || b.sig === sig) && (!best || b.w * b.h > best.w * best.h)) best = b;
  return best;
}

/** 레고판 Pixy2 응답 — 0x50 가장 큰 것: 서명(2바이트) x y w h / 0x51 ~ 0x57: 수 x y w h */
export function legoBlocks(bl: Blob[], cmd: number): number[] {
  if (cmd === 0x50) {
    const b = largest(bl);
    return b ? [b.sig & 255, b.sig >> 8, b.x, b.y, b.w, b.h] : [0, 0, 0, 0, 0, 0];
  }
  const sig = cmd - 0x50;
  const b = largest(bl, sig);
  const n = bl.filter((q) => q.sig === sig).length;
  return b ? [n, b.x, b.y, b.w, b.h] : [0, 0, 0, 0, 0];
}

/** 입구 은색 띠 위 — 컬러 센서 반사광이 흰 바닥보다 높음 */
export function onSilver(z: LZone | undefined, x: number, y: number): boolean {
  if (!z) return false;
  const o = doorOf(z.ent);
  const [dx, dz] = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] }[o.side];
  const ix = o.x + dx * 1.25, iz = o.z + dz * 1.25;
  return Math.abs(x - ix) <= (dx ? 1.25 : 12.5) && Math.abs(y - iz) <= (dz ? 1.25 : 12.5);
}
