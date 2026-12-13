// 2순위 블록 — 블루투스 메시지 · 파일 · 바뀜 대기 · 블루투스 연결 (새 프로젝트에 블록을 넣어 컴파일 → 시험 VM)
import { describe, expect, it } from 'vitest';
import { connect, insertAfter, lastInChain, type NewThing } from '../ev3file/edit';
import { walkBlocks } from '../ev3file/program';
import type { Ev3Project, ProgramEntry } from '../ev3file/project';
import { setParam } from '../ev3file/save';
import { newProject } from '../ev3file/template';
import type { BlockNode } from '../model/types';
import { compileProgram } from './compile';
import { disasm } from './disasm';
import { Vm } from './vm';

function build(steps: [NewThing, Record<string, string>?][]): { proj: Ev3Project; e: ProgramEntry; ids: string[] } {
  const proj = newProject('시험');
  const e = proj.programs[0];
  const ids: string[] = [];
  for (const [thing, vals] of steps) {
    const id = insertAfter(proj, e, lastInChain(e.program!)!, thing);
    ids.push(id);
    for (const [k, v] of Object.entries(vals ?? {})) {
      const b = condOf(e, id);
      const t = b.terms.find((x) => x.id === k);
      if (!t) throw new Error(`${b.target} 에 ${k} 없음`);
      setParam(proj, e, t, v);
    }
  }
  return { proj, e, ids };
}
/** 스위치 · 반복이면 조건 블록 */
function condOf(e: ProgramEntry, id: string): BlockNode {
  const n = e.program!.root.nodes.find((x) => x.id === id);
  if (n?.kind === 'switch') return blk(e, n.pairedId!);
  if (n?.kind === 'loop') return n.stop!;
  return blk(e, id);
}
function blk(e: ProgramEntry, id: string): BlockNode {
  for (const b of walkBlocks(e.program!.root)) if (b.id === id) return b;
  throw new Error('없음 ' + id);
}
function wire(proj: Ev3Project, e: ProgramEntry, from: string, out: string, to: string, inp: string) {
  const a = blk(e, from);
  const b = blk(e, to);
  connect(proj, e, a, a.terms.find((t) => t.id === out)!, b, b.terms.find((t) => t.id === inp)!);
}
function vmOf(proj: Ev3Project, e: ProgramEntry): Vm {
  const r = compileProgram(proj, e.file);
  expect(r.errors.map((x) => x.text)).toEqual([]);
  return new Vm(r.rbf!);
}

describe('2순위 블록', () => {
  it('파일 쓰기 → 닫기 → 읽기, 읽은 글을 메시지로 보냄', () => {
    const { proj, e, ids } = build([
      [{ kind: 'block', vix: 'FileWriteText.vix' }, { FileName: 'log', TextIn: 'hello' }],
      [{ kind: 'block', vix: 'FileWriteText.vix' }, { FileName: 'log', TextIn: '42' }],
      [{ kind: 'block', vix: 'FileClose.vix' }, { FileName: 'log' }],
      [{ kind: 'block', vix: 'FileReadText.vix' }, { FileName: 'log' }],
      [{ kind: 'block', vix: 'FileReadNumeric.vix' }, { FileName: 'log' }],
      [{ kind: 'block', vix: 'SendMessage.vix' }, { 'Message Title': 'txt' }],
      [{ kind: 'block', vix: 'SendMessageNumeric.vix' }, { 'Message Title': 'num' }],
    ]);
    wire(proj, e, ids[3], 'Text', ids[5], 'SentMessage');
    wire(proj, e, ids[4], 'Numeric', ids[6], 'SentMessage');
    const vm = vmOf(proj, e);
    vm.run(20000);
    expect(vm.files.get('log.rtf')).toBe('hello\n42\n');
    expect(vm.sent).toEqual([
      { brick: '', name: 'txt', v: 'hello' },
      { brick: '', name: 'num', v: 42 },
    ]);
  });

  it('새 메시지 기다리기 → 받은 값 보내기, 두 번 돌려도 상자 열기가 실패하지 않음', () => {
    const { proj, e, ids } = build([
      [{ kind: 'wait', vix: 'MessageUpdateNumeric.vix' }, { 'Message Title': 'go' }],
      [{ kind: 'block', vix: 'SendMessageNumeric.vix' }, { 'Message Title': 'echo' }],
    ]);
    wire(proj, e, ids[0], 'ReceivedMessage', ids[1], 'SentMessage');
    const vm = vmOf(proj, e);
    vm.run(500);
    expect(vm.sent).toEqual([]);
    vm.deliver('go', 7);
    vm.run(2000, 1e7, true);
    expect(vm.sent).toEqual([{ brick: '', name: 'echo', v: 7 }]);
  });

  it('자이로 각도가 10 이상 바뀔 때까지 기다림', () => {
    const { proj, e, ids } = build([
      [{ kind: 'wait', vix: 'DeltaWaitGyroAngle.vix' }, { Change: '10', Direction: '0' }],
      [{ kind: 'block', vix: 'SendMessageNumeric.vix' }, { 'Message Title': 'a' }],
    ]);
    wire(proj, e, ids[0], 'Angle', ids[1], 'SentMessage');
    const vm = vmOf(proj, e);
    let a = 100;
    vm.sensor = () => (a += 1);
    vm.run(20000);
    expect(vm.sent.length).toBe(1);
    expect(Number(vm.sent[0].v)).toBeGreaterThanOrEqual(111);
    expect(Number(vm.sent[0].v)).toBeLessThan(115);
  });

  it('바뀜 대기 · 블루투스 연결 블록이 모두 컴파일됨', () => {
    const things: NewThing[] = [
      ...['RotationDegreesChange', 'RotationRotationsChange', 'MotorSpeedChange', 'ColorReflectedIntensityChange', 'ColorChange', 'TouchChange', 'ButtonChange', 'TimerChange', 'DeltaWaitDistanceCM', 'IRProximityChange', 'MessageChangeValueText', 'MessageChangeValueNumeric', 'MessageCompareText', 'MessageCompareNumeric'].map((v) => ({ kind: 'wait' as const, vix: v + '.vix' })),
      ...['BluetoothMessagingOn', 'BluetoothMessagingInitiate', 'BluetoothMessagingClose', 'BluetoothMessagingOff', 'ReceiveMessage', 'ReceiveMessageBoolean', 'FileDelete'].map((v) => ({ kind: 'block' as const, vix: v + '.vix' })),
      { kind: 'switch', vix: 'MessageCompareNumeric.vix' },
      { kind: 'loop', vix: 'MessageUpdateBoolean.vix' },
    ];
    const { proj, e } = build(things.map((t) => [t, /Message/.test(t.vix) && !/Bluetooth/.test(t.vix) ? { 'Message Title': t.vix.replace('.vix', '') } : undefined]));
    const r = compileProgram(proj, e.file);
    expect(r.errors.map((x) => x.text)).toEqual([]);
  });
});

describe('매뉴얼 대조로 고친 것', () => {
  const opsOf = (proj: Ev3Project, e: ProgramEntry) => {
    const r = compileProgram(proj, e.file);
    expect(r.errors.map((x) => x.text)).toEqual([]);
    return disasm(r.rbf!).objs.flatMap((o) => o.code.map((x) => x.name));
  };
  it('모터 0초 · 0도 는 펌웨어로 보내지 않음(펌웨어는 0 = 계속 돎)', () => {
    const { proj, e } = build([
      [{ kind: 'block', vix: 'MotorTime.vix' }, { Seconds: '0' }],
      [{ kind: 'block', vix: 'MotorDistance.vix' }, { Degrees: '0' }],
      [{ kind: 'block', vix: 'MoveTime.vix' }, { Seconds: '-1' }],
    ]);
    const ops = opsOf(proj, e);
    expect(ops).not.toContain('OUTPUT_TIME_SPEED');
    expect(ops).not.toContain('OUTPUT_STEP_SPEED');
    expect(ops).not.toContain('OUTPUT_TIME_SYNC');
  });
  it('모터 방향 바꾸기 · 센서 원래 값 블록', () => {
    const { proj, e } = build([
      [{ kind: 'block', vix: 'InvertMotor.vix' }],
      [{ kind: 'block', vix: 'RawSensorValue.vix' }],
    ]);
    const ops = opsOf(proj, e);
    expect(ops).toContain('OUTPUT_POLARITY');
    expect(ops.some((x) => /GET_RAW/.test(x))).toBe(true);
  });
});

describe('빠졌던 센서 모드', () => {
  const vixes = [
    'IRRemoteCompare', 'IRRemoteChange', 'IRSeeker', 'IRSeekerDataloggingHeading', 'IRSeekerDataloggingProximity',
    'IRTrackerCompareHeading', 'IRTrackerCompareProximity', 'IRTrackerChangeHeading', 'IRTrackerChangeProximity',
    'DistanceListen', 'DistanceListenCompare', 'AdvDistanceCM', 'AdvDistanceInches',
    'ColorCalibrateMin', 'ColorCalibrateMax', 'ColorCalibrateDefault',
    'TemperatureValueCelsius', 'TemperatureValueFahrenheit', 'TemperatureCompareCelsius', 'TemperatureCompareFahrenheit',
    'TemperatureChangeCelsius', 'TemperatureChangeFahrenheit',
    'EnergyMeterInVoltage', 'EnergyMeterInCurrent', 'EnergyMeterInWattage', 'EnergyMeterOutVoltage', 'EnergyMeterOutCurrent',
    'EnergyMeterOutWattage', 'EnergyMeterJoule', 'EnergyMeterCompareInVoltage', 'EnergyMeterCompareInCurrent',
    'EnergyMeterCompareInWatt', 'EnergyMeterCompareOutVoltage', 'EnergyMeterCompareOutCurrent', 'EnergyMeterCompareOutWatt',
    'EnergyMeterCompareJoule', 'EnergyMeterChangeInVoltage', 'EnergyMeterChangeInCurrent', 'EnergyMeterChangeInWatt',
    'EnergyMeterChangeOutVoltage', 'EnergyMeterChangeOutCurrent', 'EnergyMeterChangeOutWatt', 'EnergyMeterChangeJoule',
    'VolumeValue', 'VolumeValuedBa', 'VolumeCompare', 'VolumeCompareDBA', 'DeltaWaitVolume', 'DeltaWaitVolumedBa',
    'SoundCalibrateMin', 'SoundCalibrateMax', 'SoundCalibrateDefault',
  ];
  it.each(vixes)('%s 컴파일', (v) => {
    const { proj, e } = build([[{ kind: 'block', vix: v + '.vix' }]]);
    const r = compileProgram(proj, e.file);
    expect(r.errors.map((x) => x.text)).toEqual([]);
  });
});
