import { describe, it, expect } from 'vitest';
import { SimHub, guessPorts } from './model';

describe('가상 허브 모형', () => {
  it('정한 각도만큼 돌고 멈춤', () => {
    let t = 0;
    const m = new SimHub(() => t);
    m.mdeg(0, 360, 720);
    expect(m.kinds[0]).toBe('motorM');
    expect(m.mdone(0)).toBe(false);
    t = 250;
    expect(m.mget(0, 'rel')).toBe(180);
    t = 600;
    expect(m.mdone(0)).toBe(true);
    expect(m.mget(0, 'rel')).toBe(360);
    expect(m.mget(0, 'vel')).toBe(0);
  });
  it('뒤로 · 절대 위치 · 상대 위치 정하기', () => {
    let t = 0;
    const m = new SimHub(() => t);
    m.mdeg(1, -90, 900);
    t = 1000;
    expect(m.mget(1, 'rel')).toBe(-90);
    m.mabs(1, 0, 500, 2);
    t = 2000;
    expect(m.mget(1, 'abs')).toBe(0);
    m.mset_rel(1, 0);
    expect(m.mget(1, 'rel')).toBe(0);
    expect(m.mget(1, 'abs')).toBe(0);
  });
  it('센서 · 단추 · 기울기', () => {
    let t = 0;
    const m = new SimHub(() => t);
    m.setSensor(2, { color: 9 });
    expect(m.scolor(2)).toBe(9);
    expect(m.kinds[2]).toBe('color');
    expect(m.srefl(2)).toBe(40);
    m.press(1, true);
    t = 300;
    expect(m.button(1)).toBe(300);
    m.tiltIn = [30, 0, 0];
    m.reset_yaw(0);
    expect(m.tilt()).toBe('0,0,0');
  });
  it('코드로 포트 짐작', () => {
    expect(guessPorts('motor_pair.pair(motor_pair.PAIR_1, port.A, port.B)\ncolor_sensor.color(port.C)\ndistance_sensor.distance(port.D)')).toEqual(['motorM', 'motorM', 'color', 'distance', 'none', 'none']);
  });
});
