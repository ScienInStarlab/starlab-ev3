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
  it('바깥 점(집게)이 있으면 반지름 원보다 먼저 벽에 막힘 — 돌 때도', () => {
    const a: Arena = { w: 200, d: 100, walls: false, boxes: [{ x0: 63, x1: 64, z0: 0, z1: 100 }], color: () => [255, 255, 255] };
    const jaw: DriveCfg = { ...cfg, pts: [[15, -5, false], [15, 5, false]] };
    // 원(반지름 8)만이면 50 → 앞으로 가도 막히지 않을 거리, 집게 끝(15)은 벽(63)에 닿음
    expect(drive({ x: 47.5, z: 50, h: 0 }, cfg, a, 10, 10).bump).toBe(false);
    expect(drive({ x: 47.5, z: 50, h: 0 }, jaw, a, 10, 10).bump).toBe(true);
    // 오른쪽 벽 옆에서 제자리 돌기 — 집게 끝이 벽에 닿으면 벽에서 조금 밀려나며 돎(벽 안으로는 안 들어감)
    const side: Arena = { ...a, boxes: [{ x0: 0, x1: 200, z0: 62, z1: 63 }] };
    const r = drive({ x: 50, z: 50, h: 0.5 }, jaw, side, 12.3, -12.3);
    expect(r.bump).toBe(true);
    const tip = (q: { x: number; z: number; h: number }) => q.z + Math.sin(q.h) * 15 + Math.cos(q.h) * 5;
    expect(tip(r.pose)).toBeLessThan(61.8);
    expect(drive({ x: 50, z: 50, h: 0.5 }, cfg, side, 12.3, -12.3).bump).toBe(false);
  });
  it('곧게 가다 기둥 끝에 모서리가 걸리면 미끄러져 빠져나감 · 벽을 정면으로 박으면 그대로', () => {
    // 문틀 기둥(x 30 ~ , z 28.8 ~ 30) 끝 바로 위에 뒤 모서리(뒤 5.5 · 왼쪽 7.4)가 있고 비스듬히(239°) 앞으로 — 예전엔 그 자리에 갇힘
    const post: Arena = { w: 240, d: 150, walls: false, boxes: [{ x0: 30, z0: 28.8, x1: 121.2, z1: 30 }], color: () => [255, 255, 255] };
    const pc: DriveCfg = { ...cfg, pts: [[-5.503182033624086, 7.372583562237693, false], [-5.503182033624086, -7.372583562237693, false], [6, 7, false], [6, -7, false]] };
    const q0 = { x: 20.721597862207368, z: 29.32483277018404, h: 23.016001571073577 };
    let q = q0;
    for (let i = 0; i < 40; i++) q = drive(q, pc, post, 1, 1).pose;
    expect(Math.hypot(q.x - q0.x, q.z - q0.z)).toBeGreaterThan(1.5);
    // 정면으로 벽에 붙으면 옆으로 미끄러져 가지 않음
    const wall: Arena = { ...post, boxes: [{ x0: 60, z0: 0, x1: 61, z1: 150 }] };
    let w = { x: 53.6, z: 75, h: 0 };
    for (let i = 0; i < 40; i++) w = drive(w, pc, wall, 1, 1).pose;
    expect(Math.abs(w.z - 75)).toBeLessThan(0.3);
  });
  it('낮은 벽을 넘는 점(over)은 움직이지 않는 원판에 막히지 않음', () => {
    const a: Arena = { w: 200, d: 100, walls: false, boxes: [], discs: [{ x: 64, z: 50, r: 0.8 }], color: () => [255, 255, 255] };
    expect(drive({ x: 47.8, z: 50, h: 0 }, { ...cfg, pts: [[15, 0, false]] }, a, 10, 10).bump).toBe(true);
    expect(drive({ x: 47.8, z: 50, h: 0 }, { ...cfg, pts: [[15, 0, true]] }, a, 10, 10).bump).toBe(false);
  });
});
