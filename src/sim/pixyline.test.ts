import { describe, expect, it } from 'vitest';
import { darkView, legoLine, traceLine } from './pixyline';
import { type Arena, type Pose } from './drive';

// 매트 — 검은 선 조각들(가로 · 세로 띠, 폭 1.9 cm)
type Seg = { x0: number; z0: number; x1: number; z1: number };
const W = 0.95;
const arena = (segs: Seg[]): Arena => ({
  w: 200,
  d: 200,
  walls: false,
  boxes: [],
  color: (x, z) =>
    segs.some((s) => x >= Math.min(s.x0, s.x1) - W && x <= Math.max(s.x0, s.x1) + W && z >= Math.min(s.z0, s.z1) - W && z <= Math.max(s.z0, s.z1) + W)
      ? [20, 20, 20]
      : [255, 255, 255],
});
// 로봇은 (100, 150) 에서 위(−z)를 봄 — 오른쪽 = +x
const P: Pose = { x: 100, z: 150, h: -Math.PI / 2 };
const see = (segs: Seg[], turn = 0) => legoLine(traceLine(darkView(arena(segs), P), turn));
const up = { x0: 100, z0: 160, x1: 100, z1: 60 };

describe('Pixy2 선 추적(0x5a) 흉내', () => {
  it('곧은 선 — 가운데, 교차로 없음', () => {
    const [x, code, n, back] = see([up]);
    expect(Math.abs(x - 64)).toBeLessThanOrEqual(2);
    expect([code, n, back]).toEqual([255, 255, 0]);
  });
  it('선이 없으면 255', () => {
    expect(see([])[0]).toBe(255);
  });
  it('네 갈래 — 갈래 수 4, turn 으로 갈래를 고름', () => {
    const segs = [up, { x0: 80, z0: 143, x1: 120, z1: 143 }];
    expect(see(segs, 0)[2]).toBe(4);
    expect(Math.abs(see(segs, 0)[0] - 64)).toBeLessThanOrEqual(3);
    expect(see(segs, 90)[0]).toBeLessThan(30);
    expect(see(segs, -90)[0]).toBeGreaterThan(98);
  });
  it('T(곧장 + 오른쪽) — 갈래 수 3', () => {
    const segs = [up, { x0: 100, z0: 143, x1: 120, z1: 143 }];
    expect(see(segs)[2]).toBe(3);
    expect(see(segs, -90)[0]).toBeGreaterThan(98);
  });
  it('오른쪽으로 꺾인 선 — 교차로 아님, 머리는 오른쪽', () => {
    const segs = [{ x0: 100, z0: 160, x1: 100, z1: 143 }, { x0: 100, z0: 143, x1: 130, z1: 143 }];
    const [x, , n] = see(segs);
    expect(n).toBe(255);
    expect(x).toBeGreaterThan(98);
  });
});

describe('Pixy2 — 가로선이 그림 맨 위면', () => {
  it('너머가 안 보이니 곧장(교차로로 세지 않음)', () => {
    // 가로선이 보이는 끝(약 11 cm 앞)에 걸림
    const segs = [up, { x0: 80, z0: 139.5, x1: 120, z1: 139.5 }];
    const [x, , n] = see(segs);
    expect(n).toBe(255);
    expect(Math.abs(x - 64)).toBeLessThanOrEqual(3);
  });
});

describe('Pixy2 — 비스듬히 들어온 교차로', () => {
  it('왼쪽 짧은 가지가 곧장 갈래와 같은 줄에 걸려도 곧장을 고름', () => {
    // 오른쪽으로 긴 가지, 왼쪽으로 5 cm 짧은 가지, 로봇은 왼쪽으로 4° 기울어 9 cm 앞에서 봄
    const segs = [{ x0: 100, z0: 170, x1: 100, z1: 100 }, { x0: 95, z0: 141, x1: 100, z1: 141 }, { x0: 100, z0: 141, x1: 120, z1: 141 }];
    for (const d of [2, 4, 6, 9])
      for (const z of [150, 149, 148, 147]) {
        const s = traceLine(darkView(arena(segs), { x: 100.3, z, h: -Math.PI / 2 - d / 57.3 }), 0);
        if (s.n) expect(Math.abs(s.head!.x - 39)).toBeLessThan(14);
      }
  });
});
