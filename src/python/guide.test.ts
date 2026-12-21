import { describe, expect, it } from 'vitest';
import { API } from './api';
import { compilePython } from './compile';
import { GUIDE, insertItem, itemFor, missingSetup, searchGuide } from './guide';

describe('API 안내서', () => {
  for (const g of GUIDE)
    for (const i of g.items)
      it(`예시가 그대로 컴파일됨 — ${g.name} › ${i.sig}`, () => {
        const m = missingSetup('', i);
        const r = compilePython([...m.imports, ...m.setup, i.code, ''].join('\n'));
        expect(r.errors).toEqual([]);
        expect(r.rbf!.length).toBeGreaterThan(20);
        // 다시 넣으면 준비 줄을 또 넣지 않음
        const again = missingSetup([...m.imports, ...m.setup, i.code].join('\n'), i);
        expect(again).toEqual({ imports: [], setup: [] });
      });
  it('쓸 수 있는 것이 모두 안내서에 있음', () => {
    const all = new Set(GUIDE.flatMap((g) => g.items.flatMap((i) => i.keys)));
    expect(Object.keys(API).filter((k) => !all.has(k))).toEqual([]);
    expect([...all].filter((k) => !API[k])).toEqual([]);
  });
  it('찾기', () => {
    const n = (q: string) => searchGuide(q).flatMap((g) => g.items.map((i) => i.sig));
    expect(n('초음파')).toContain('ultra.distance() · presence()');
    expect(n('RUN angle')).toContain('motor.run_angle(speed, rotation_angle, then, wait)');
    expect(n('ㅁㄴㅇ')).toEqual([]);
    expect(n('').length).toBeGreaterThan(40);
  });
  it('빈 글에 예시를 차례로 넣어도 늘 컴파일됨', () => {
    let src = '';
    for (const g of GUIDE)
      for (const i of g.items) {
        if (i.needs?.some((x) => /InfraredSensor|Pixy2|OpenMV/.test(x))) continue; // 센서 다섯은 포트가 모자람
        src = insertItem(src, src.length, i).src;
        expect([i.sig, compilePython(src).errors]).toEqual([i.sig, []]);
      }
    expect(src.match(/EV3Brick\(\)/g)!.length).toBe(1);
  });
  it('카메라 예시도 컴파일됨', () => {
    let src = '';
    for (const i of GUIDE.find((g) => g.id === 'camera')!.items) {
      src = insertItem(src, src.length, i).src;
      expect([i.sig, compilePython(src).errors]).toEqual([i.sig, []]);
    }
    expect(src).toContain('from pybricks.iodevices import Pixy2, OpenMV');
  });
  it('커서 줄의 들여쓰기에 맞추고 같은 모듈 import 에 이름을 더함', () => {
    const turn = GUIDE.flatMap((g) => g.items).find((i) => i.sig.startsWith('motor.run_time'))!;
    const src = 'from pybricks.parameters import Color\n\nfor i in range(2):\n    print(i)\n';
    const r = insertItem(src, src.indexOf('print'), turn);
    expect(r.src).toBe('from pybricks.parameters import Color, Port\nfrom pybricks.ev3devices import Motor\n\nmotor = Motor(Port.A)\n\nfor i in range(2):\n    print(i)\n    motor.run_time(500, 2000)\n');
    expect(r.src.slice(0, r.pos).endsWith('2000)')).toBe(true);
  });
  it('쓰고 있는 센서 포트는 피함', () => {
    const infra = GUIDE.flatMap((g) => g.items).find((i) => i.keys.includes('InfraredSensor'))!;
    expect(insertItem('from pybricks.ev3devices import UltrasonicSensor\nfrom pybricks.parameters import Port\nu = UltrasonicSensor(Port.S4)\n', 0, infra).src).toContain('infra = InfraredSensor(Port.S1)');
  });
  it('낱말로 찾기', () => {
    expect(itemFor('motor.run_angle')!.sig).toMatch(/^motor\.run_angle/);
    expect(itemFor('robot.stop')!.sig).toMatch(/^robot\.stop/);
    expect(itemFor('wait')!.sig).toBe('wait(time)');
    expect(itemFor('zzz')).toBeUndefined();
  });
});
