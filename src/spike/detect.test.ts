import { describe, it, expect } from 'vitest';
import { isSpikePython } from './detect';

describe('파이썬 파일 종류', () => {
  it('스파이크', () => {
    expect(isSpikePython('from hub import light_matrix\nimport runloop\n')).toBe(true);
    expect(isSpikePython('import motor, runloop\nfrom hub import port\n')).toBe(true);
    expect(isSpikePython('import motor_pair\n')).toBe(true);
  });
  it('EV3', () => {
    expect(isSpikePython('from pybricks.hubs import EV3Brick\n')).toBe(false);
    expect(isSpikePython('#!/usr/bin/env python3\nfrom ev3dev2.motor import LargeMotor\n')).toBe(false);
    expect(isSpikePython('print(1)\n')).toBe(false);
  });
});
