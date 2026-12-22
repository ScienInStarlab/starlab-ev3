import { describe, it, expect } from 'vitest';
import { COURSES, courseOrder, endsOf, toTile, fromTile, things, heightAt, victimSpots, inGreen, RescueMatch, MATCH_MS, type Place } from './rescue';
import { drive, ray, type Arena } from './drive';

describe('레스큐 경기장', () => {
  it('돌리기 · 뒤집기와 되돌리기', () => {
    const p: Place = { k: 'curve', r: 1, f: true };
    const [x, z] = toTile(p, 10, 20);
    expect(fromTile(p, x, z)).toEqual([10, 20]);
    expect(endsOf({ k: 'straight', r: 1 })).toEqual(['N', 'S']);
    expect(endsOf({ k: 'curve', r: 0, f: true })).toEqual(['W', 'N']);
  });
  it('연습 코스는 출발부터 조난자 방까지 모든 타일이 이어짐', () => {
    for (const { c } of COURSES) {
      const o = courseOrder(c);
      expect(o.length).toBe(c.tiles.length);
      expect(c.tiles[o[o.length - 1]]!.k).toBe('victim');
    }
  });
  it('출입문 안쪽 19 cm · 페트병 · 언덕 높이', () => {
    const c = COURSES[1].c;
    const t = things(c);
    const [a, b] = t.boxes;
    const gap = Math.max(b.z0 - a.z1, a.z0 - b.z1, b.x0 - a.x1, a.x0 - b.x1);
    expect(gap).toBeCloseTo(19, 5);
    expect(t.discs.length).toBe(1);
    expect(t.gates[0].p.k).toBe('start');
    const r = t.ramps[0];
    const ox = (r.i % c.cols) * 60, oz = Math.floor(r.i / c.cols) * 60;
    const [x, z] = toTile(r.p, 30, 30);
    expect(heightAt(c, t, ox + x, oz + z)).toBeCloseTo(5, 5);
  });
  it('조난자 자리는 초록 칸 밖 27곳 · 구조는 캔이 초록 칸 + 로봇이 마지막 방에서 멈춤', () => {
    const c = COURSES[0].c;
    const s = victimSpots(c);
    expect(s.length).toBe(27);
    expect(s.every((p) => !inGreen(c, p.x, p.z))).toBe(true);
    const m = new RescueMatch(c);
    const [gx, gz] = toTile(c.tiles[0]!, 15, 15);
    expect(inGreen(c, gx, gz)).toBe(true);
    m.end(90, 90, { x: gx, z: gz }); // 로봇이 다른 방 — 구조 아님
    expect(m.rescued).toBe(false);
    m.end(40, 30, { x: gx, z: gz });
    expect(m.rescued).toBe(true);
  });
  it('방은 차례대로, 선 이탈 없이 지나야 점수 · 재출발해도 두 번 세지 않음', () => {
    const c = COURSES[0].c;
    const m = new RescueMatch(c);
    m.update(10, 30, 90, true, false);
    m.update(10, 90, 90, true, false); // 출발 방 통과
    expect(m.roomPoints()).toBe(10);
    expect(m.update(10, 90, 95, false, false)).toBe('line'); // 지그재그 방에서 선 이탈
    m.update(10, 150, 90, true, false);
    expect(m.roomPoints()).toBe(10);
    m.restart();
    m.update(10, 30, 90, true, false);
    m.update(10, 90, 90, true, false);
    m.update(10, 150, 90, true, false);
    expect(m.roomPoints()).toBe(20);
    m.update(MATCH_MS, 150, 90, true, false);
    expect(m.over).toBe(true);
  });
  it('로봇이 캔을 밀고 · 초음파가 캔과 페트병을 봄', () => {
    const can = { x: 60, z: 50, r: 3.3, move: true };
    const a: Arena = { w: 200, d: 100, walls: true, boxes: [], discs: [can, { x: 150, z: 50, r: 5 }], color: () => [255, 255, 255] };
    expect(ray(a, 40, 50, 0)).toBeCloseTo(16.7, 1);
    let pose = { x: 40, z: 50, h: 0 };
    for (let i = 0; i < 20; i++) pose = drive(pose, { wheel: 5.6, track: 12, left: 1, right: 2, dir: 1, radius: 8 }, a, 90, 90).pose;
    expect(can.x).toBeGreaterThan(70);
    expect(can.x - pose.x).toBeCloseTo(11.3, 1);
    // 페트병은 밀리지 않고 막힘
    const r = drive({ x: 136, z: 50, h: 0 }, { wheel: 5.6, track: 12, left: 1, right: 2, dir: 1, radius: 8 }, { ...a, discs: [{ x: 150, z: 50, r: 5 }] }, 90, 90);
    expect(r.bump).toBe(true);
  });
});
