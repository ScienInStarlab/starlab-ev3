// 센서 · 모터 · 브릭 명령이 펌웨어 명령으로 맞게 바뀌는지
import { describe, expect, it } from 'vitest';
import { Vm, type VmIo } from '../compiler/vm';
import { compilePython } from './compile';

const HEAD = `from pybricks.hubs import EV3Brick
from pybricks.ev3devices import *
from pybricks.parameters import *
from pybricks.tools import wait, StopWatch, DataLog
from pybricks.robotics import DriveBase
from pybricks.media.ev3dev import Font
from pybricks.messaging import *
ev3 = EV3Brick()
`;
function vm(src: string, set?: (v: Vm) => void, io?: Partial<VmIo>): Vm {
  const r = compilePython(HEAD + src);
  expect(r.errors).toEqual([]);
  const v = new Vm(r.rbf!);
  if (io) v.io = { hw: () => undefined, ...io };
  set?.(v);
  v.run(3e6);
  expect(v.threads.every((t) => t.done)).toBe(true);
  return v;
}
const lines = (v: Vm) => v.hw.filter((x) => x.name === 'UI_DRAW.TEXT').map((x) => String(x.args[3]));
const calls = (v: Vm, n: string) => v.hw.filter((x) => x.name === n).map((x) => x.args);
const errs = (src: string) => compilePython(HEAD + src).errors.map((e) => e.text);

describe('센서', () => {
  it('rgb · 비컨 · 리모컨 · silent', () => {
    const v = vm(
      `c = ColorSensor(Port.S1)
ir = InfraredSensor(Port.S4)
us = UltrasonicSensor(Port.S2)
r, g, b = c.rgb()
print(r, g, b, c.rgb())
d, a = ir.beacon(2)
print(d, a, ir.beacon(1))
p = ir.buttons(1)
print(len(p), Button.LEFT_UP in p, Button.RIGHT_DOWN in p, Button.BEACON in p, Button.LEFT_UP in ir.buttons(1), any(ir.buttons(3)))
print(us.distance(silent=True))`,
      (v) => {
        v.sensor = (port, m) => {
          const [mode, k] = [m % 100, Math.floor(m / 100)];
          if (port === 0) return [220, 44, 880][k];
          if (port === 1) return mode === 3 ? 12.3 : 99;
          if (mode === 1) return [0, -128, -10, 40][k] ?? 0;
          return k === 0 ? 6 : 0;
        };
      },
    );
    expect(lines(v)).toEqual(['50 10 100 (50, 10, 100)', '40 -30 (100, 0)', '2 True True False True False', '123']);
  });
  it('잘못 쓴 것을 알려 줌', () => {
    expect(errs(`ir = InfraredSensor(Port.S4)\nprint(ir.beacon(5))`)[0]).toContain('1 ~ 4');
    expect(errs(`ir = InfraredSensor(Port.S4)\nprint(Button.UP in ir.buttons(1))`)[0]).toContain('LEFT_UP');
    expect(errs(`print(Button.LEFT_UP in ev3.buttons.pressed())`)[0]).toContain('CENTER');
  });
});

describe('모터', () => {
  it('톱니 — 각도 · 속도 · 거리', () => {
    const v = vm(
      `m = Motor(Port.A, gears=[12, 36])
m.run_angle(100, 90)
print(m.angle())
m.run(175)`,
      undefined,
      { count: () => 0 },
    );
    expect(calls(v, 'OUTPUT_STEP_SPEED')[0]).toEqual([0, 1, 29, 0, 270, 0, 1]);
    expect(calls(v, 'OUTPUT_SPEED')[0]).toEqual([0, 1, 50]);
    let n = 0;
    const w = vm(`m = Motor(Port.A, Direction.COUNTERCLOCKWISE, [[12, 24], [10, 20]])\nprint(m.angle())`, undefined, { count: () => (n++ ? -400 : 0) });
    expect(lines(w)).toEqual(['100']);
    expect(errs('m = Motor(Port.A, gears=[12])')[0]).toContain('[12, 36]');
    expect(errs('a = Motor(Port.A, gears=[12, 36])\nb = Motor(Port.B)\nd = DriveBase(a, b, 56, 100)\nd.straight(1)')[0]).toContain('gears');
  });
  it('track_target · done · duty_limit', () => {
    let at = 0;
    const v = vm(`m = Motor(Port.B)\nm.track_target(60)\nm.track_target(0)\nprint(m.done())\nm.run_until_stalled(1000, duty_limit=30)`, undefined, { count: () => at });
    expect(calls(v, 'OUTPUT_STEP_SPEED')).toEqual([[0, 2, 60, 0, 60, 0, 1]]);
    expect(lines(v)).toEqual(['True']);
    expect(calls(v, 'OUTPUT_POWER')).toEqual([[0, 2, 30]]);
    at = 1;
  });
  it('stalled — 0.2초 넘게 느리면', () => {
    const src = `m = Motor(Port.A)
m.run(500)
print(m.stalled())
wait(300)
print(m.stalled())
m.stop()
print(m.stalled())`;
    expect(lines(vm(src, undefined, { speed: () => 2 }))).toEqual(['False', 'True', 'False']);
    expect(lines(vm(src, undefined, { speed: () => 45 }))).toEqual(['False', 'False', 'False']);
  });
  it('DriveBase.arc · state', () => {
    const D = `l = Motor(Port.B)\nr = Motor(Port.C)\nd = DriveBase(l, r, 56, 100)\n`;
    // 바깥 바퀴 = 반지름 + 50mm, 안쪽 비율 100/200
    const a = calls(vm(D + 'd.arc(150, angle=90)\nd.arc(-150, angle=90)\nd.arc(150, distance=-100)\nd.arc(0, angle=90)'), 'OUTPUT_STEP_SYNC');
    const deg = Math.round(((90 * 200 * 2) / 56));
    expect(a[0]).toEqual([0, 6, 40, 50, deg, 1]);
    expect(a[1]).toEqual([0, 6, 40, -50, deg, 1]);
    expect(a[2].slice(2, 4)).toEqual([-40, 50]);
    expect(a[3].slice(2, 5)).toEqual([40, 200, Math.round((90 * 50 * 2) / 56)]);
    expect(errs(D + 'd.arc(100)')[0]).toContain('angle');
    let k = 0;
    const v = vm(D + `s = d.state()\nprint(len(s), s[0], s[2])\ndist, sp, ang, rate = d.state()\nprint(ang == d.angle(), d.done())`, undefined, { count: (p) => (k++ < 8 ? 0 : p === 1 ? 360 : 360), speed: () => 10 });
    expect(lines(v)).toHaveLength(2);
    expect(lines(v)[1]).toBe('True True');
  });
});

describe('브릭', () => {
  it('배터리 · 글꼴 · end', () => {
    const v = vm(`print(ev3.battery.voltage(), ev3.battery.current())
big = Font(size=24, bold=True)
ev3.screen.set_font(big)
print('A', end='')
print('B', 1)
ev3.screen.set_font(Font(size=10))
print('c', end=' ')
print('d')`);
    const t = calls(v, 'UI_DRAW.TEXT');
    expect(t.map((x) => x[3])).toEqual(['7500 200', 'A', 'B 1', 'c ', 'd']);
    expect(t.map((x) => [x[1], x[2]])).toEqual([[0, 0], [0, 10], [16, 10], [0, 26], [16, 26]]);
    expect(calls(v, 'UI_DRAW.SELECT_FONT').map((x) => x[0])).toEqual([0, 2, 2, 0, 0]);
  });
  it('센서가 꽂혀 있지 않으면(NaN) 눌리지 않은 것으로', () => {
    const src = `t = TouchSensor(Port.S1)\nu = UltrasonicSensor(Port.S4)\nprint(t.pressed(), u.presence())`;
    expect(lines(vm(src, (v) => (v.sensor = () => NaN)))).toEqual(['False False']);
    expect(lines(vm(src, (v) => (v.sensor = () => 1)))).toEqual(['True True']);
  });
  it('화면에 글을 쓰는 프로그램은 시작할 때 화면부터 지움', () => {
    const v = vm(`print('a')`);
    const names = v.hw.filter((x) => x.name.startsWith('UI_DRAW')).map((x) => x.name);
    expect(names.slice(0, 2)).toEqual(['UI_DRAW.FILLWINDOW', 'UI_DRAW.UPDATE']);
    expect(names).toContain('UI_DRAW.TEXT');
    // 화면을 쓰지 않는 프로그램은 브릭의 실행 화면을 그대로 둠
    const w = vm(`wait(10)`);
    expect(calls(w, 'UI_DRAW.FILLWINDOW')).toHaveLength(0);
  });
  it('큰 글꼴도 아래로 넘치면 밀어 올림', () => {
    const v = vm(`ev3.screen.set_font(Font(size=24))\nfor i in range(10):\n    print(i)`);
    expect(calls(v, 'UI_DRAW.SCROLL')).toHaveLength(2);
    expect(Math.max(...calls(v, 'UI_DRAW.TEXT').map((x) => Number(x[2])))).toBe(112);
  });
  it('DataLog', () => {
    const v = vm(`log = DataLog('time', 'angle', name='test')
for i in range(3):
    log.log(i, i * 1.5)
more = DataLog(name='b', extension='txt', timestamp=False, append=True)
more.log('hi')`);
    expect(v.files.get('test.csv')).toBe('time, angle\n0, 0.0\n1, 1.5\n2, 3.0\n');
    expect(v.files.get('b.txt')).toBe('hi\n');
  });
  it('메시지', () => {
    const src = `server = BluetoothMailboxServer()
server.wait_for_connection()
n = NumericMailbox('num', server)
t = TextMailbox('word', server)
b = LogicMailbox('ok', server)
n.send(3)
t.send('go', 'EV3')
b.send(True)
print(n.wait_new(), t.read(), b.read())
t.wait()
print(t.read())`;
    const r = compilePython(HEAD + src);
    expect(r.errors).toEqual([]);
    const v = new Vm(r.rbf!);
    v.run(1e6, 50);
    expect(v.sent).toEqual([{ brick: '', name: 'num', v: 3 }, { brick: 'EV3', name: 'word', v: 'go' }, { brick: '', name: 'ok', v: 1 }]);
    v.deliver('num', 7.5);
    v.run(1e6, 100, true);
    v.deliver('word', 'hello');
    v.run(1e6, 1e4, true);
    expect(lines(v)).toEqual(['7.5  False', 'hello']);
  });
});

describe('데이지체인 (brick=2 ~ 4)', () => {
  it('이어 붙인 브릭의 모터 · 센서는 그 층으로 · 기다림은 OUTPUT_TEST 되풀이', () => {
    let busy = 3;
    const v = vm(
      `a = Motor(Port.A)
b = Motor(Port.B, brick=2)
t = TouchSensor(Port.S1, brick=3)
c = ColorSensor(Port.S1)
b.run_angle(300, 90)
a.run(100)
print(t.pressed(), c.reflection())`,
      (v) => {
        v.sensor = () => 1;
      },
      { busy: (n, args) => n === 'OUTPUT_READY' && args[0] === 1 && busy-- > 0 },
    );
    const outs = v.outputs.map((o) => `${o.name}:${o.layer}:${o.nos}`);
    expect(outs).toContain('OUTPUT_STEP_SPEED:1:2');
    expect(outs).toContain('OUTPUT_SPEED:0:1');
    // 끝날 때 모터를 쓴 두 브릭을 모두 멈춤
    expect(outs.filter((s) => s.startsWith('OUTPUT_STOP:') && s.endsWith(':15'))).toEqual(['OUTPUT_STOP:0:15', 'OUTPUT_STOP:1:15']);
    // OUTPUT_READY 가 아니라 OUTPUT_TEST 로 기다려서, 바쁜 동안 되풀이한 뒤 넘어감
    expect(busy).toBeLessThan(0);
    expect(calls(v, 'OUTPUT_READY')).toContainEqual([1, 2]);
    const si = v.hw.filter((x) => x.name === 'INPUT_DEVICE.READY_SI');
    expect(si.some((x) => x.layer === 2 && x.args[0] === 0)).toBe(true);
    expect(si.some((x) => !x.layer && x.args[0] === 0)).toBe(true);
  });
  it('잘못 쓴 brick · 다른 브릭의 두 바퀴 · 같은 자리 다른 센서', () => {
    expect(errs('m = Motor(Port.A, brick=5)')[0]).toMatch(/1 ~ 4/);
    expect(errs('n = 2\nm = Motor(Port.A, brick=n)')[0]).toMatch(/1 ~ 4/);
    expect(errs('l = Motor(Port.B)\nr = Motor(Port.C, brick=2)\nd = DriveBase(l, r, 56, 114)')[0]).toMatch(/같은 브릭/);
    expect(errs('a = TouchSensor(Port.S1, brick=2)\nb = ColorSensor(Port.S1, brick=2)\nprint(a.pressed(), b.color())')[0]).toMatch(/브릭 2/);
    // 다른 브릭이면 같은 칸에 다른 센서여도 됨
    expect(errs('a = TouchSensor(Port.S1)\nb = ColorSensor(Port.S1, brick=2)\nprint(a.pressed(), b.color())')).toEqual([]);
    // brick=1 은 이 브릭
    expect(compilePython(HEAD + 'm = Motor(Port.A, brick=1)\nm.run(100)').sensors).toEqual(['none', 'none', 'none', 'none']);
  });
});
