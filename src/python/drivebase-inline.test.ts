import { it, expect } from 'vitest';
import { compilePython } from './compile';
import { Vm } from '../compiler/vm';

it('DriveBase(Motor(Port.B), Motor(Port.C), …) 처럼 모터를 바로 적어도 움직임', () => {
  const r = compilePython(`from pybricks.ev3devices import Motor
from pybricks.parameters import Port
from pybricks.robotics import DriveBase
from pybricks.tools import wait
robot = DriveBase(Motor(Port.B), Motor(Port.C), wheel_diameter=56, axle_track=120)
robot.drive(120, -45)
wait(100)
`);
  expect(r.errors).toEqual([]);
  const v = new Vm(r.rbf!);
  v.run(1e5);
  const sp = v.hw.filter((x) => x.name === 'OUTPUT_SPEED').map((x) => x.args[2]);
  expect(sp).toEqual([14, 33]);
});
