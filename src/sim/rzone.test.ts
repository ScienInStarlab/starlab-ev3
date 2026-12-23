import { describe, expect, it } from 'vitest';
import { makeLineCourse, doorOf, inZone, zoneRect, V, TRI } from './rline';
import { zoneWalls, triWall, dropSpot, zoneBlobs, legoBlocks, onSilver, type Ball } from './rzone';

const courses = Array.from({ length: 20 }, () => makeLineCourse(3));
const hitBox = (bx: { x0: number; z0: number; x1: number; z1: number }[], x: number, z: number) => bx.some((b) => x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1);

describe('구조 구역 — 벽 · 대피 지점 · Pixy 물체', () => {
  it('벽은 구역을 두르고 입구 · 출구 자리만 뚫려 있음', () => {
    for (const c of courses) {
      const z = c.zone!;
      const w = zoneWalls(z);
      const r = zoneRect(z);
      for (const d of [z.ent, z.ext]) {
        const o = doorOf(d);
        // 문 가운데를 지나는 선 위에 벽이 없음
        for (let t = -3; t <= 3; t += 0.5) expect(hitBox(w, o.x - V[d.side][0] * t, o.z - V[d.side][1] * t)).toBe(false);
      }
      // 둘레의 나머지는 모두 막힘
      const doors = [doorOf(z.ent), doorOf(z.ext)];
      const pts: [number, number][] = [];
      for (let x = r.x0 + 1; x < r.x1; x += 2) pts.push([x, r.z0 - 0.5], [x, r.z1 + 0.5]);
      for (let y = r.z0 + 1; y < r.z1; y += 2) pts.push([r.x0 - 0.5, y], [r.x1 + 0.5, y]);
      for (const [x, y] of pts) {
        const open = doors.some((o) => Math.hypot(o.x - x, o.z - y) < 15);
        expect(hitBox(w, x, y)).toBe(!open);
      }
    }
  });
  it('빗변 기둥은 삼각형 빗변 위', () => {
    const t = courses[0].zone!.green;
    for (const d of triWall(t)) expect(Math.abs((d.x - t.x) * t.dx + (d.z - t.z) * t.dz - TRI)).toBeLessThan(0.01);
  });
  it('빗변 앞에서 놓으면 삼각형 안으로 떨어지고, 멀면 안 떨어짐', () => {
    const z = courses[0].zone!;
    const t = z.red;
    // 빗변 가운데에서 바깥(구역 가운데 쪽)으로 12 cm, 삼각형을 봄
    const mx = t.x + (t.dx * TRI) / 2, mz = t.z + (t.dz * TRI) / 2;
    const nx = t.dx / Math.SQRT2, nz = t.dz / Math.SQRT2;
    const near = { x: mx + nx * 12, z: mz + nz * 12, h: Math.atan2(-nz, -nx) };
    const d = dropSpot(near, 8, z);
    expect(d?.red).toBe(true);
    const far = { x: mx + nx * 40, z: mz + nz * 40, h: near.h };
    expect(dropSpot(far, 8, z)).toBe(null);
  });
  it('Pixy — 정면의 공은 가운데(x ≈ 128), 가까울수록 y 큼, 구역 밖에서는 아무것도 안 보임', () => {
    const z = courses[1].zone!;
    const r = zoneRect(z);
    const cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2;
    const ball: Ball = { x: cx + 30, z: cz, r: 2.25, dead: false };
    const far = zoneBlobs(z, { x: cx - 20, z: cz, h: 0 }, 8, [ball]).find((b) => b.sig === 1)!;
    const near = zoneBlobs(z, { x: cx + 5, z: cz, h: 0 }, 8, [ball]).find((b) => b.sig === 1)!;
    expect(Math.abs(far.x - 128)).toBeLessThan(3);
    expect(near.y).toBeGreaterThan(far.y);
    expect(near.w).toBeGreaterThan(far.w);
    // 오른쪽으로 돌면(시계 방향) 공은 그림 왼쪽으로
    const turned = zoneBlobs(z, { x: cx - 20, z: cz, h: 0.3 }, 8, [ball]).find((b) => b.sig === 1)!;
    expect(turned.x).toBeLessThan(100);
    expect(zoneBlobs(z, { x: r.x0 - 30, z: cz, h: 0 }, 8, [ball])).toEqual([]);
    expect(legoBlocks(zoneBlobs(z, { x: cx - 20, z: cz, h: 0 }, 8, [ball]), 0x51)[0]).toBe(1);
    expect(legoBlocks([], 0x51)).toEqual([0, 0, 0, 0, 0]);
  });
  it('은색 띠는 입구 안쪽 가장자리에만', () => {
    for (const c of courses) {
      const z = c.zone!;
      const o = doorOf(z.ent);
      expect(onSilver(z, o.x + V[z.ent.side][0] * 1.2, o.z + V[z.ent.side][1] * 1.2)).toBe(true);
      expect(onSilver(z, o.x - V[z.ent.side][0] * 3, o.z - V[z.ent.side][1] * 3)).toBe(false);
      expect(inZone(z, o.x + V[z.ent.side][0] * 1.2, o.z + V[z.ent.side][1] * 1.2)).toBe(true);
    }
  });
});
