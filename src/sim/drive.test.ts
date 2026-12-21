import { describe, it, expect } from 'vitest';
import { drive, sense, ray, colorId, type Arena, type DriveCfg } from './drive';

const white: Arena = { w: 200, d: 100, walls: true, boxes: [], color: (x) => (x < 100 ? [255, 255, 255] : [20, 20, 20]) };
const cfg: DriveCfg = { wheel: 5.6, track: 12, left: 1, right: 2, dir: 1, radius: 8 };

describe('가상 매트 로봇', () => {
  it('두 바퀴가 한 바퀴 돌면 바퀴 둘레만큼 앞으로', () => {
    const { pose } = drive({ x: 50, z: 50, h: 0 }, cfg, white, 360, 360);
    expect(pose.x).toBeCloseTo(50 + Math.PI * 5.6, 5);
    expect(pose.z).toBeCloseTo(50, 5);
  });
  it('왼쪽만 돌면 오른쪽(시계 방향)으로 돎 · 제자리 회전 각도', () => {
    expect(drive({ x: 50, z: 50, h: 0 }, cfg, white, 100, 0).pose.h).toBeGreaterThan(0);
    // 제자리 90° — 바퀴가 track·π/4 만큼
    const deg = ((12 * Math.PI) / 4 / (Math.PI * 5.6)) * 360;
    expect((drive({ x: 50, z: 50, h: 0 }, cfg, white, deg, -deg).pose.h * 180) / Math.PI).toBeCloseTo(90, 5);
  });
  it('벽에 막힘', () => {
    const r = drive({ x: 190, z: 50, h: 0 }, { ...cfg, radius: 8 }, white, 360, 360);
    expect(r.bump).toBe(true);
    expect(r.pose.x).toBe(190);
  });
  it('초음파 · 컬러 · 자이로 · 터치', () => {
    const pr = { pose: { x: 50, z: 50, h: 0 }, h0: 0, rate: 0 };
    expect(sense(white, 'ultra', { fwd: 5, side: 0 }, pr, 0, 0)).toBe(145);
    expect(sense(white, 'color', { fwd: 5, side: 0 }, pr, 0, 0)).toBe(65);
    expect(sense(white, 'color', { fwd: 60, side: 0 }, pr, 2, 0)).toBe(1);
    expect(sense(white, 'gyro', { fwd: 0, side: 0 }, { ...pr, pose: { ...pr.pose, h: Math.PI / 2 } }, 0, 0)).toBe(90);
    expect(sense(white, 'touch', { fwd: 0, side: 0 }, { ...pr, pose: { x: 199.5, z: 50, h: 0 } }, 0, 0)).toBe(1);
    const box: Arena = { ...white, boxes: [{ x0: 80, z0: 40, x1: 90, z1: 60 }] };
    expect(ray(box, 50, 50, 0)).toBeCloseTo(30, 5);
  });
  it('색 이름', () => {
    expect([colorId([220, 30, 30]), colorId([30, 160, 60]), colorId([30, 80, 220]), colorId([240, 210, 40]), colorId([250, 250, 250]), colorId([10, 10, 10]), colorId(null)]).toEqual([5, 3, 2, 4, 6, 1, 0]);
  });
});
