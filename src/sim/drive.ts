// 가상 매트의 바퀴 로봇 — 움직임과 센서 값(3D 그림과 따로, 시험할 수 있게 순수 계산만)
// 단위: cm · 매트 위에서 보아 x 오른쪽, z 아래쪽. 방향 h(라디안)는 앞쪽 = (cos h, sin h),
// h 가 늘면 위에서 보아 시계 방향(= EV3 자이로 + 방향).

export interface Pose { x: number; z: number; h: number }
export interface Box { x0: number; z0: number; x1: number; z1: number }
/** 둥근 물체(페트병 기둥 · 조난자 캔) — move 면 로봇이 밀 수 있음 */
export interface Disc { x: number; z: number; r: number; move?: boolean }
export interface Arena {
  w: number;
  d: number;
  walls: boolean;
  boxes: Box[];
  discs?: Disc[];
  /** 매트 색 (x, z) → [r, g, b] 0 ~ 255, 매트 밖이면 null */
  color(x: number, z: number): [number, number, number] | null;
  /** 반짝이는 곳(은색 띠)의 반사광 — 없으면 undefined */
  shine?(x: number, z: number): number | undefined;
}
export interface DriveCfg {
  /** 바퀴 지름 · 바퀴 사이(cm) */
  wheel: number;
  track: number;
  /** 바퀴 모터 포트(0 = A …) */
  left: number;
  right: number;
  /** 모터가 뒤집혀 달려 + 가 뒤로 가면 −1 */
  dir: 1 | -1;
  /** 로봇 몸 반지름(벽에 부딪힘) */
  radius: number;
  /** 몸 · 집게의 바깥 점들(앞 · 오른쪽 cm, 낮은 벽을 넘는지) — 있으면 반지름 원과 함께 이 점들도 벽에 막힘(돌 때도) */
  pts?: [number, number, boolean][];
}
/** 센서 자리 — 로봇 기준 앞(+) · 오른쪽(+) cm */
/** a = 센서가 보는 방향(도, 앞 0 · 오른쪽 +90) */
export interface Mount { fwd: number; side: number; a?: number }

export const fwdOf = (h: number) => ({ x: Math.cos(h), z: Math.sin(h) });
export function at(p: Pose, m: Mount) {
  return { x: p.x + Math.cos(p.h) * m.fwd - Math.sin(p.h) * m.side, z: p.z + Math.sin(p.h) * m.fwd + Math.cos(p.h) * m.side };
}

function inside(a: Arena, x: number, z: number, pad: number): boolean {
  if (a.walls && (x < pad || z < pad || x > a.w - pad || z > a.d - pad)) return true;
  // 상자와 원(반지름 pad) — 가장 가까운 점까지의 거리(모서리는 둥글게: 문틀에 걸리지 않게)
  if (a.boxes.some((b) => Math.hypot(x - Math.max(b.x0, Math.min(b.x1, x)), z - Math.max(b.z0, Math.min(b.z1, z))) < pad)) return true;
  return (a.discs ?? []).some((d) => !d.move && Math.hypot(x - d.x, z - d.z) < d.r + pad);
}

/** 바깥 점마다 벽 · 상자 · 기둥에 닿았는지 — over 인 점은 낮은 벽(움직이지 않는 원판, 예: 대피 지점 빗변 6 cm)을 넘음 */
function ptsHit(a: Arena, q: Pose, pts: [number, number, boolean][]): boolean[] {
  const c = Math.cos(q.h), s = Math.sin(q.h);
  return pts.map(([f, sd, over]) => {
    const x = q.x + c * f - s * sd, z = q.z + s * f + c * sd;
    if (a.walls && (x < 0 || z < 0 || x > a.w || z > a.d)) return true;
    if (a.boxes.some((b) => x > b.x0 - 0.2 && x < b.x1 + 0.2 && z > b.z0 - 0.2 && z < b.z1 + 0.2)) return true;
    return !over && (a.discs ?? []).some((d) => !d.move && Math.hypot(x - d.x, z - d.z) < d.r + 0.2);
  });
}

/** 로봇이 움직이는 물체(캔)를 밂 — 로봇 몸(원)과 겹치면 바깥으로 밀어냄. 벽 · 기둥에 막히면 false */
export function pushDiscs(p: Pose, radius: number, a: Arena): boolean {
  for (const d of a.discs ?? []) {
    if (!d.move) continue;
    const dx = d.x - p.x, dz = d.z - p.z;
    const dist = Math.hypot(dx, dz);
    const need = radius + d.r;
    // 로봇 앞은 납작한 판 — 앞에 있는 물체는 곧장 앞으로 밂(옆으로 미끄러지지 않게)
    const c = Math.cos(p.h), sn = Math.sin(p.h);
    const f = dx * c + dz * sn, sd = -dx * sn + dz * c;
    let nx: number, nz: number;
    if (f > 0 && Math.abs(sd) < radius * 0.8) {
      if (f >= need) continue;
      nx = p.x + c * need - sn * sd;
      nz = p.z + sn * need + c * sd;
    } else {
      if (dist >= need) continue;
      const ux = dist > 1e-6 ? dx / dist : c, uz = dist > 1e-6 ? dz / dist : sn;
      nx = p.x + ux * need;
      nz = p.z + uz * need;
    }
    const blocked = (a.walls && (nx < d.r || nz < d.r || nx > a.w - d.r || nz > a.d - d.r))
      || a.boxes.some((b) => nx > b.x0 - d.r && nx < b.x1 + d.r && nz > b.z0 - d.r && nz < b.z1 + d.r)
      || (a.discs ?? []).some((o) => o !== d && Math.hypot(nx - o.x, nz - o.z) < o.r + d.r);
    if (blocked) return false;
    d.x = nx;
    d.z = nz;
  }
  return true;
}

/** 모터가 돈 각도(도)만큼 움직임 — 벽 · 상자에 막히면 그 자리 */
export function drive(p: Pose, c: DriveCfg, a: Arena, dL: number, dR: number): { pose: Pose; bump: boolean } {
  const k = (Math.PI / 180) * (c.wheel / 2) * c.dir;
  const l = dL * k, r = dR * k;
  const s = (l + r) / 2;
  const dh = (l - r) / c.track;
  const hm = p.h + dh / 2;
  const n: Pose = { x: p.x + Math.cos(hm) * s, z: p.z + Math.sin(hm) * s, h: p.h + dh };
  if (c.pts) {
    // 새로 벽에 닿는 점이 있으면 그대로는 못 감(이미 닿아 있던 점은 빠져나갈 수 있게 봐줌).
    // 벽에 스치는 로봇은 밀려 미끄러짐 — 돌기만 · 가기만 · 조금 옆으로 밀린 자리 중 닿지 않는 첫 자리로
    const pts = c.pts, hp = ptsHit(a, p, pts);
    const free = (q: Pose) => !ptsHit(a, q, pts).some((h, i) => h && !hp[i]) && !(inside(a, q.x, q.z, c.radius) && !inside(a, p.x, p.z, c.radius));
    if (!free(n)) {
      const cands: Pose[] = [];
      // 뒤로 밀다 한쪽 모서리만 벽에 닿으면, 닿은 점을 축으로 돌아 벽에 판판하게 붙음 — 가운데가 가려던 쪽으로 가는 쪽으로
      // (앞으로 갈 때는 집게 끝이 걸려 엉뚱하게 휘지 않게 하지 않음)
      const hn = ptsHit(a, n, pts), ci = hn.findIndex((h, i) => h && !hp[i]);
      if (ci >= 0 && s < -1e-6) {
        const [f0, sd0] = pts[ci]!;
        const cx = p.x + Math.cos(p.h) * f0 - Math.sin(p.h) * sd0, cz = p.z + Math.sin(p.h) * f0 + Math.cos(p.h) * sd0;
        const rx = p.x - cx, rz = p.z - cz, rr = Math.hypot(rx, rz);
        if (rr > 1) {
          const dir = { x: Math.cos(p.h) * Math.sign(s), z: Math.sin(p.h) * Math.sign(s) };
          const piv = (t: number): Pose => ({ x: cx + rx * Math.cos(t) - rz * Math.sin(t), z: cz + rx * Math.sin(t) + rz * Math.cos(t), h: p.h + t });
          const t = Math.abs(s) / rr;
          const go = [piv(t), piv(-t)].filter((q) => (q.x - p.x) * dir.x + (q.z - p.z) * dir.z > 0);
          cands.push(...go);
        }
      }
      const trail = ci >= 0 && hn.every((h, i) => !h || hp[i] || pts[i]![0] * s < 0);
      if (Math.abs(dh) < 1e-9 && Math.abs(s) > 1e-9 && trail) {
        // 곧게 가다 뒤따라오는 쪽(앞으로 갈 때 뒤쪽 점)만 새로 닿음: 제자리(돌기만 = 그대로)가 늘 '닿지 않는 자리'라
        // 미끄러지지 못하고 갇힘(문틀 끝에 뒤 모서리가 걸린 채 앞으로 못 감) → 가려던 쪽에서 ±67.5° 안으로 같은 거리만큼 비껴 가 봄.
        // 앞쪽이 닿으면(벽 · 물체에 박음) 예전처럼 멈춤
        const dir = Math.atan2(n.z - p.z, n.x - p.x), len = Math.abs(s);
        for (const off of [22.5, -22.5, 45, -45, 67.5, -67.5]) {
          const t = dir + (off * Math.PI) / 180;
          cands.push({ x: p.x + Math.cos(t) * len, z: p.z + Math.sin(t) * len, h: p.h });
        }
        const q = cands.find(free);
        return { pose: q ? { ...q } : { ...p }, bump: true };
      }
      cands.push({ x: p.x, z: p.z, h: n.h });
      for (const push of [0.3, 0.6])
        for (let k = 0; k < 8; k++) {
          const t = (k * Math.PI) / 4;
          cands.push({ x: p.x + Math.cos(t) * push, z: p.z + Math.sin(t) * push, h: n.h });
        }
      cands.push({ x: n.x, z: n.z, h: p.h });
      const q = cands.find(free);
      return { pose: q ? { ...q } : { ...p }, bump: true };
    }
  }
  if (inside(a, n.x, n.z, c.radius) && !inside(a, p.x, p.z, c.radius)) return { pose: { ...p, h: n.h }, bump: true };
  if (a.discs?.some((d) => d.move)) {
    const save = a.discs.map((d) => [d.x, d.z]);
    if (!pushDiscs(n, c.radius, a)) {
      a.discs.forEach((d, i) => ((d.x = save[i][0]), (d.z = save[i][1])));
      return { pose: { ...p, h: n.h }, bump: true };
    }
  }
  return { pose: n, bump: false };
}

/** 앞으로 쏜 빛이 벽 · 상자에 닿는 거리(cm), 없으면 Infinity */
export function ray(a: Arena, x: number, z: number, h: number, max = 300): number {
  const dx = Math.cos(h), dz = Math.sin(h);
  let best = Infinity;
  const hit = (t: number) => {
    if (t > 0 && t < best) best = t;
  };
  const seg = (b: Box) => {
    // 상자와 반직선 (slab)
    let t0 = -Infinity, t1 = Infinity;
    for (const [o, d, lo, hi] of [[x, dx, b.x0, b.x1], [z, dz, b.z0, b.z1]] as const) {
      if (Math.abs(d) < 1e-9) {
        if (o < lo || o > hi) return;
      } else {
        const ta = (lo - o) / d, tb = (hi - o) / d;
        t0 = Math.max(t0, Math.min(ta, tb));
        t1 = Math.min(t1, Math.max(ta, tb));
      }
    }
    if (t0 <= t1) hit(t0 > 0 ? t0 : t1 > 0 && t0 <= 0 ? 0.01 : -1);
  };
  for (const b of a.boxes) seg(b);
  for (const d of a.discs ?? []) {
    // 원과 반직선
    const ox = x - d.x, oz = z - d.z;
    const bq = ox * dx + oz * dz;
    const cq = ox * ox + oz * oz - d.r * d.r;
    const disc = bq * bq - cq;
    if (disc < 0) continue;
    const t = -bq - Math.sqrt(disc);
    hit(t > 0 ? t : cq < 0 ? 0.01 : -1);
  }
  if (a.walls) {
    if (dx > 0) hit((a.w - x) / dx);
    if (dx < 0) hit(-x / dx);
    if (dz > 0) hit((a.d - z) / dz);
    if (dz < 0) hit(-z / dz);
  }
  return best > max ? Infinity : best;
}

const lum = (c: [number, number, number]) => (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255;

/** 매트 색 → EV3 컬러 센서 번호(0 없음 1 검정 2 파랑 3 초록 4 노랑 5 빨강 6 흰색 7 갈색) */
export function colorId(c: [number, number, number] | null): number {
  if (!c) return 0;
  const [r, g, b] = c.map((v) => v / 255);
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  const L = lum(c);
  if (mx - mn < 0.2) return L < 0.3 ? 1 : L > 0.6 ? 6 : 0;
  let hue = 0;
  if (mx === r) hue = ((g - b) / (mx - mn)) * 60;
  else if (mx === g) hue = (2 + (b - r) / (mx - mn)) * 60;
  else hue = (4 + (r - g) / (mx - mn)) * 60;
  if (hue < 0) hue += 360;
  if (mx < 0.25) return 1;
  if (hue < 20 || hue >= 330) return mx < 0.55 ? 7 : 5;
  if (hue < 45) return mx < 0.6 ? 7 : 4;
  if (hue < 75) return 4;
  if (hue < 170) return 3;
  if (hue < 270) return 2;
  return 5;
}
/** 반사광 % — 검정 ≈ 5, 흰색 ≈ 65 */
export const reflect = (c: [number, number, number] | null) => (c ? Math.round(5 + lum(c) * 60) : 0);

export type Kind = 'touch' | 'color' | 'ultra' | 'gyro' | 'ir';
export interface Probe { pose: Pose; h0: number; rate: number }

/** 반사광(%) → 센서 원래 값 — 밝을수록 작아짐. 센서마다 다른 어림값 */
export const rawReflect = (pct: number): number => Math.round(600 - pct * 4);

/** 매트가 정하는 센서 값 — 모르는 종류 · 모드는 undefined(손으로 넣은 값을 씀) */
export function sense(a: Arena, kind: Kind, m: Mount, pr: Probe, mode: number, k: number): number | undefined {
  const p = at(pr.pose, m);
  switch (kind) {
    case 'color': {
      const c = a.color(p.x, p.z);
      const sh = a.shine?.(p.x, p.z);
      if (sh !== undefined && (mode === 0 || mode === 2)) return mode === 2 ? 6 : sh;
      if (mode === 2) return colorId(c);
      if (mode === 4) return c ? c[k] ?? 0 : 0;
      if (mode === 1) return 8;
      if (mode === 3) return rawReflect(reflect(c)); // 반사광 원래 값
      return reflect(c);
    }
    case 'ultra': {
      // 초음파는 부채꼴로 퍼짐 — 가운데와 ±4° · ±8° 중 가장 가까운 것
      const look = pr.pose.h + ((m.a ?? 0) * Math.PI) / 180;
      const d = Math.min(...[-8, -4, 0, 4, 8].map((g) => ray(a, p.x, p.z, look + (g * Math.PI) / 180, 255)));
      const cm = d === Infinity ? 255 : Math.min(255, Math.round(d * 10) / 10);
      return mode === 1 ? Math.round((cm / 2.54) * 10) / 10 : mode === 2 ? (cm < 255 ? 1 : 0) : cm;
    }
    case 'ir': {
      if (mode !== 0) return undefined;
      const d = ray(a, p.x, p.z, pr.pose.h + ((m.a ?? 0) * Math.PI) / 180, 100);
      return d === Infinity ? 100 : Math.min(100, Math.round(d * 0.7));
    }
    case 'gyro': {
      const ang = Math.round(((pr.pose.h - pr.h0) * 180) / Math.PI);
      if (mode === 1) return Math.round(pr.rate);
      if (mode === 3) return k === 1 ? Math.round(pr.rate) : ang;
      return ang;
    }
    case 'touch': {
      if (mode !== 0) return undefined;
      const f = fwdOf(pr.pose.h);
      const tx = p.x + f.x * 1.2, tz = p.z + f.z * 1.2;
      return inside(a, tx, tz, 0) || (a.discs ?? []).some((d) => Math.hypot(tx - d.x, tz - d.z) < d.r) ? 1 : 0;
    }
  }
  return undefined;
}
