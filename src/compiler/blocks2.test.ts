// 2순위 블록 — 블루투스 메시지 · 파일 · 바뀜 대기 · 블루투스 연결 (새 프로젝트에 블록을 넣어 컴파일 → 시험 VM)
import { describe, expect, it } from 'vitest';
import { addStart, insertLoose, cutWire, connect, connectSeq, renameLoop, connectTunnel, snapNext, SPREAD, cutTunnel, deleteNode, disconnect, resizeStruct, setSwitchView, insertAfter, insertAt, lastInChain, type NewThing } from '../ev3file/edit';
import { walkBlocks } from '../ev3file/program';
import type { Ev3Project, ProgramEntry } from '../ev3file/project';
import { setParam } from '../ev3file/save';
import { newProject } from '../ev3file/template';
import type { BlockNode, LoopNode, Node, SwitchNode } from '../model/types';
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

describe('루프 · 스위치 안팎으로 데이터 와이어(터널)', () => {
  function find(e: ProgramEntry, pred: (n: Node) => boolean): Node {
    let hit: Node | undefined;
    const walk = (d: { nodes: Node[] }) => {
      for (const n of d.nodes) {
        if (pred(n)) hit = n;
        if (n.kind === 'loop') walk(n.body);
        if (n.kind === 'switch') n.cases.forEach(walk);
      }
    };
    walk(e.program!.root);
    return hit!;
  }
  it('밖 값 → 루프 안 · 그 안 스위치 칸 블록, 루프 안 값 → 밖 블록', () => {
    const proj = newProject('시험');
    const e = proj.programs[0];
    const k = insertAfter(proj, e, lastInChain(e.program!)!, { kind: 'block', vix: 'X3.Lib:GlobalConstSingle' });
    setParam(proj, e, blk(e, k).terms.find((t) => t.id === 'valueIn')!, '42');
    insertAfter(proj, e, lastInChain(e.program!)!, { kind: 'loop', vix: 'StopAfterNumberIterations.vix' });
    const loop = find(e, (n) => n.kind === 'loop') as LoopNode;
    setParam(proj, e, loop.stop!.terms.find((t) => t.id === 'Iterations To Run')!, '1');
    const s1 = insertAt(proj, e, { loopStart: find(e, (n) => n.kind === 'loop') as LoopNode }, { kind: 'block', vix: 'SendMessageNumeric.vix' });
    setParam(proj, e, blk(e, s1).terms.find((t) => t.id === 'Message Title')!, 'in');
    const sw = insertAfter(proj, e, blk(e, s1), { kind: 'switch', vix: 'CaseSelector_Boolean.vix' });
    setSwitchView(proj, e, find(e, (n) => n.id === sw) as SwitchNode, false);
    const swn = find(e, (n) => n.id === sw) as SwitchNode;
    const t0 = swn.cases.find((c) => /true/i.test(c.pattern))!;
    const s2 = insertAt(proj, e, { caseStart: swn, caseId: t0.id }, { kind: 'block', vix: 'SendMessageNumeric.vix' });
    setParam(proj, e, blk(e, s2).terms.find((t) => t.id === 'Message Title')!, 'deep');
    const sel = blk(e, swn.pairedId!);
    setParam(proj, e, sel.terms.find((t) => t.id === 'Boolean')!, 'True');
    const s3 = insertAfter(proj, e, find(e, (n) => n.kind === 'loop'), { kind: 'block', vix: 'SendMessageNumeric.vix' });
    setParam(proj, e, blk(e, s3).terms.find((t) => t.id === 'Message Title')!, 'out');
    wire(proj, e, k, 'valueOut', s1, 'SentMessage');
    wire(proj, e, k, 'valueOut', s2, 'SentMessage');
    // 루프 횟수(안) → 밖
    const lp = find(e, (n) => n.kind === 'loop') as LoopNode;
    wire(proj, e, lp.index!.id, 'Loop Index', s3, 'SentMessage');
    const lp2 = find(e, (n) => n.kind === 'loop') as LoopNode;
    expect(lp2.tunnels.length).toBe(2);
    const vm = vmOf(proj, e);
    vm.run(20000);
    expect(vm.sent).toEqual([
      { brick: '', name: 'in', v: 42 },
      { brick: '', name: 'deep', v: 42 },
      { brick: '', name: 'out', v: 0 },
    ]);
  });
  it('터널에서 다시 끌어 안쪽 다른 블록(스위치 칸 안)에 — 루프 터널은 하나 그대로', () => {
    const proj = newProject('시험');
    const e = proj.programs[0];
    const k = insertAfter(proj, e, lastInChain(e.program!)!, { kind: 'block', vix: 'X3.Lib:GlobalConstSingle' });
    setParam(proj, e, blk(e, k).terms.find((t) => t.id === 'valueIn')!, '7');
    insertAfter(proj, e, lastInChain(e.program!)!, { kind: 'loop', vix: 'StopAfterNumberIterations.vix' });
    setParam(proj, e, (find(e, (n) => n.kind === 'loop') as LoopNode).stop!.terms.find((t) => t.id === 'Iterations To Run')!, '1');
    const s1 = insertAt(proj, e, { loopStart: find(e, (n) => n.kind === 'loop') as LoopNode }, { kind: 'block', vix: 'SendMessageNumeric.vix' });
    setParam(proj, e, blk(e, s1).terms.find((t) => t.id === 'Message Title')!, 'a');
    const sw = insertAfter(proj, e, blk(e, s1), { kind: 'switch', vix: 'CaseSelector_Boolean.vix' });
    setSwitchView(proj, e, find(e, (n) => n.id === sw) as SwitchNode, false);
    let swn = find(e, (n) => n.id === sw) as SwitchNode;
    const t0 = swn.cases.find((c) => /true/i.test(c.pattern))!;
    const s2 = insertAt(proj, e, { caseStart: swn, caseId: t0.id }, { kind: 'block', vix: 'SendMessageNumeric.vix' });
    setParam(proj, e, blk(e, s2).terms.find((t) => t.id === 'Message Title')!, 'b');
    setParam(proj, e, blk(e, swn.pairedId!).terms.find((t) => t.id === 'Boolean')!, 'True');
    wire(proj, e, k, 'valueOut', s1, 'SentMessage');
    let lp = find(e, (n) => n.kind === 'loop') as LoopNode;
    expect(lp.tunnels.length).toBe(1);
    const b2 = blk(e, s2);
    connectTunnel(proj, e, lp, lp.tunnels[0].id, b2, b2.terms.find((t) => t.id === 'SentMessage')!);
    lp = find(e, (n) => n.kind === 'loop') as LoopNode;
    swn = find(e, (n) => n.id === sw) as SwitchNode;
    expect(lp.tunnels.length).toBe(1);
    expect(swn.tunnels.length).toBe(1);
    const vm = vmOf(proj, e);
    vm.run(20000);
    expect(vm.sent).toEqual([
      { brick: '', name: 'a', v: 7 },
      { brick: '', name: 'b', v: 7 },
    ]);
  });
});

describe('스위치 펼친 보기 · 탭 보기', () => {
  it('참/거짓 스위치(펼친 보기)는 안으로 와이어가 막히고, 탭 보기로 바꾸면 이어짐 · 터널이 있으면 다시 펼칠 수 없음', () => {
    const proj = newProject('시험');
    const e = proj.programs[0];
    const k = insertAfter(proj, e, lastInChain(e.program!)!, { kind: 'block', vix: 'X3.Lib:GlobalConstSingle' });
    setParam(proj, e, blk(e, k).terms.find((t) => t.id === 'valueIn')!, '5');
    const sw = insertAfter(proj, e, blk(e, k), { kind: 'switch', vix: 'CaseSelector_Boolean.vix' });
    const get = () => e.program!.root.nodes.find((n) => n.id === sw) as SwitchNode;
    expect(get().flat).toBe(true);
    const t0 = get().cases.find((c) => /true/i.test(c.pattern))!;
    const s1 = insertAt(proj, e, { caseStart: get(), caseId: t0.id }, { kind: 'block', vix: 'SendMessageNumeric.vix' });
    setParam(proj, e, blk(e, s1).terms.find((t) => t.id === 'Message Title')!, 'x');
    setParam(proj, e, blk(e, get().pairedId!).terms.find((t) => t.id === 'Boolean')!, 'True');
    expect(() => wire(proj, e, k, 'valueOut', s1, 'SentMessage')).toThrow(/탭 보기/);
    setSwitchView(proj, e, get(), false);
    expect(get().flat).toBe(false);
    expect(get().cases.every((c) => c.rect.y === 30)).toBe(true);
    wire(proj, e, k, 'valueOut', s1, 'SentMessage');
    expect(get().tunnels.length).toBe(1);
    expect(() => setSwitchView(proj, e, get(), true)).toThrow();
    const vm = vmOf(proj, e);
    vm.run(20000);
    expect(vm.sent).toEqual([{ brick: '', name: 'x', v: 5 }]);
  });
  it('탭 보기 ↔ 펼친 보기 오가도 그대로 컴파일', () => {
    const proj = newProject('시험');
    const e = proj.programs[0];
    const sw = insertAfter(proj, e, lastInChain(e.program!)!, { kind: 'switch', vix: 'CaseSelector_Boolean.vix' });
    const get = () => e.program!.root.nodes.find((n) => n.id === sw) as SwitchNode;
    setSwitchView(proj, e, get(), false);
    setSwitchView(proj, e, get(), true);
    expect(get().flat).toBe(true);
    expect(compileProgram(proj, e.file).errors).toEqual([]);
  });
});

describe('시작 블록 여럿 = 동시에 실행(EV3 Lab 멀티태스킹)', () => {
  it('시작 블록을 하나 더 두고 그 뒤에 블록 — 두 줄 모두 실행, 하나 남으면 지울 수 없음', () => {
    const proj = newProject('시험');
    const e = proj.programs[0];
    const a = insertAfter(proj, e, lastInChain(e.program!)!, { kind: 'block', vix: 'SendMessageNumeric.vix' });
    setParam(proj, e, blk(e, a).terms.find((t) => t.id === 'Message Title')!, 'a');
    const st = addStart(proj, e);
    const b = insertAfter(proj, e, blk(e, st), { kind: 'block', vix: 'SendMessageNumeric.vix' });
    setParam(proj, e, blk(e, b).terms.find((t) => t.id === 'Message Title')!, 'b');
    expect(e.program!.root.nodes.filter((n) => n.kind === 'block' && n.tag === 'StartBlock').length).toBe(2);
    const res = compileProgram(proj, e.file);
    expect(res.errors).toEqual([]);
    const vm = vmOf(proj, e);
    vm.run(20000);
    expect(vm.sent.map((x) => x.name).sort()).toEqual(['a', 'b']);
    deleteNode(proj, e, blk(e, st));
    const left = e.program!.root.nodes.filter((n) => n.kind === 'block' && n.tag === 'StartBlock');
    expect(left.length).toBe(1);
    expect(() => deleteNode(proj, e, left[0])).toThrow();
  });

  it('시작 블록을 눌러 실행 = 그 시작 블록 줄만', () => {
    const proj = newProject('시험');
    const e = proj.programs[0];
    const first = e.program!.root.nodes.find((n) => n.kind === 'block' && n.tag === 'StartBlock')!;
    const a = insertAfter(proj, e, lastInChain(e.program!)!, { kind: 'block', vix: 'SendMessageNumeric.vix' });
    setParam(proj, e, blk(e, a).terms.find((t) => t.id === 'Message Title')!, 'a');
    const st = addStart(proj, e);
    const b = insertAfter(proj, e, blk(e, st), { kind: 'block', vix: 'SendMessageNumeric.vix' });
    setParam(proj, e, blk(e, b).terms.find((t) => t.id === 'Message Title')!, 'b');
    const sentBy = (only: string) => {
      const res = compileProgram(proj, e.file, only);
      expect(res.errors).toEqual([]);
      const vm = new Vm(res.rbf!);
      vm.run(20000);
      return vm.sent.map((x) => x.name);
    };
    expect(sentBy(st)).toEqual(['b']);
    expect(sentBy(first.id)).toEqual(['a']);
    expect(compileProgram(proj, e.file, 'nope').errors[0].text).toMatch(/찾지 못했어요/);
  });
});

describe('반복 · 스위치 크기 · 터널 와이어 끊기', () => {
  it('반복 크기를 키우면 오른쪽 끝 · 터널이 따라가고, 안 블록보다 작게는 안 됨', () => {
    const proj = newProject('시험');
    const e = proj.programs[0];
    insertAfter(proj, e, lastInChain(e.program!)!, { kind: 'loop', vix: 'StopAfterNumberIterations.vix' });
    const lp = () => e.program!.root.nodes.find((n) => n.kind === 'loop') as LoopNode;
    insertAt(proj, e, { loopStart: lp() }, { kind: 'block', vix: 'SendMessageNumeric.vix' });
    const after = insertAfter(proj, e, lp(), { kind: 'block', vix: 'SendMessageNumeric.vix' });
    const ax = blk(e, after).rect.x;
    const w0 = lp().rect.w;
    const got = resizeStruct(proj, e, lp(), w0 + 200, lp().rect.h + 80);
    expect(lp().rect.w).toBe(w0 + 200);
    expect(blk(e, after).rect.x).toBe(ax + 200);
    expect(lp().terms.find((t) => t.id === 'SequenceOut')!.rect.x).toBe(got.w - 18);
    const small = resizeStruct(proj, e, lp(), 10, 10);
    expect(small.w).toBeGreaterThan(100);
    expect(compileProgram(proj, e.file).errors).toEqual([]);
  });
  it('스위치(탭 보기) 크기를 바꾸면 칸도 같이', () => {
    const proj = newProject('시험');
    const e = proj.programs[0];
    const sw = insertAfter(proj, e, lastInChain(e.program!)!, { kind: 'switch', vix: 'CaseSelector_Boolean.vix' });
    const get = () => e.program!.root.nodes.find((n) => n.id === sw) as SwitchNode;
    setSwitchView(proj, e, get(), false);
    const r = resizeStruct(proj, e, get(), 400, 300);
    expect(get().cases.every((c) => c.rect.w === r.w - 20 && c.rect.h === r.h - 40)).toBe(true);
    expect(compileProgram(proj, e.file).errors).toEqual([]);
  });
  it('터널로 들어간 와이어를 안쪽 입력에서 끊으면 빈 터널 · 바깥 와이어도 없어짐', () => {
    const proj = newProject('시험');
    const e = proj.programs[0];
    const k = insertAfter(proj, e, lastInChain(e.program!)!, { kind: 'block', vix: 'X3.Lib:GlobalConstSingle' });
    insertAfter(proj, e, lastInChain(e.program!)!, { kind: 'loop', vix: 'StopAfterNumberIterations.vix' });
    const lp = () => e.program!.root.nodes.find((n) => n.kind === 'loop') as LoopNode;
    const s1 = insertAt(proj, e, { loopStart: lp() }, { kind: 'block', vix: 'SendMessageNumeric.vix' });
    wire(proj, e, k, 'valueOut', s1, 'SentMessage');
    expect(lp().tunnels.length).toBe(1);
    const b = lp().body.nodes.find((n) => n.id === s1) as BlockNode;
    disconnect(proj, e, b, b.terms.find((t) => t.id === 'SentMessage')!);
    expect(lp().tunnels.length).toBe(0);
    expect(lp().body.wires.filter((w) => !w.joints.some((j) => j.t === 'N' && /Sequence/.test(j.term))).length).toBe(0);
    expect(e.program!.root.wires.some((w) => w.joints.some((j) => j.t === 'N' && j.node === k && j.term === 'valueOut'))).toBe(false);
    expect(compileProgram(proj, e.file).errors).toEqual([]);
  });
});

describe('터널째 끊기', () => {
  it('터널을 끊으면 바깥 · 안쪽(여러 블록) 와이어가 모두 없어지고 블록 칸은 비워짐', () => {
    const proj = newProject('시험');
    const e = proj.programs[0];
    const k = insertAfter(proj, e, lastInChain(e.program!)!, { kind: 'block', vix: 'X3.Lib:GlobalConstSingle' });
    insertAfter(proj, e, lastInChain(e.program!)!, { kind: 'loop', vix: 'StopAfterNumberIterations.vix' });
    const lp = () => e.program!.root.nodes.find((n) => n.kind === 'loop') as LoopNode;
    const s1 = insertAt(proj, e, { loopStart: lp() }, { kind: 'block', vix: 'SendMessageNumeric.vix' });
    const s2 = insertAfter(proj, e, lp().body.nodes.find((n) => n.id === s1)!, { kind: 'block', vix: 'SendMessageNumeric.vix' });
    wire(proj, e, k, 'valueOut', s1, 'SentMessage');
    wire(proj, e, k, 'valueOut', s2, 'SentMessage');
    expect(lp().tunnels.length).toBe(1);
    cutTunnel(proj, e, lp(), lp().tunnels[0].id);
    expect(lp().tunnels.length).toBe(0);
    const isData = (w: { joints: { t: string; term?: string }[] }) => !w.joints.some((j) => j.t === 'N' && /Sequence/.test(j.term ?? ''));
    expect(lp().body.wires.filter(isData).length).toBe(0);
    expect(e.program!.root.wires.filter(isData).length).toBe(0);
    for (const id of [s1, s2]) expect((lp().body.nodes.find((n) => n.id === id) as BlockNode).terms.find((t) => t.id === 'SentMessage')!.wire).toBeFalsy();
    expect(compileProgram(proj, e.file).errors).toEqual([]);
  });
});

describe('실행 순서 끌어 잇기 · 갈라져 함께 실행 · 붙은 블록 벌리기', () => {
  it('a 에서 c 로 끌어 이으면 a → b 와 a → c 가 함께 실행, 뒤에서 앞으로는 안 됨', () => {
    const proj = newProject('시험');
    const e = proj.programs[0];
    const ids: string[] = [];
    for (const name of ['a', 'b', 'c']) {
      const id = insertAfter(proj, e, lastInChain(e.program!)!, { kind: 'block', vix: 'SendMessageNumeric.vix' });
      setParam(proj, e, blk(e, id).terms.find((t) => t.id === 'Message Title')!, name);
      ids.push(id);
    }
    const [a, b, c] = ids;
    connectSeq(proj, e, blk(e, a), blk(e, c));
    const out = blk(e, a).terms.find((t) => t.id === 'SequenceOut')!.wire;
    const w = e.program!.root.wires.find((x) => x.id === out)!;
    const ends = w.joints.filter((j) => j.t === 'N').map((j) => (j as { node: string }).node);
    expect(ends).toEqual(expect.arrayContaining([a, b, c]));
    expect(blk(e, b).terms.find((t) => t.id === 'SequenceOut')!.wire).toBeFalsy();
    const res = compileProgram(proj, e.file);
    expect(res.errors).toEqual([]);
    const vm = vmOf(proj, e);
    vm.run(20000);
    expect(vm.sent.map((x) => x.name).sort()).toEqual(['a', 'b', 'c']);
    expect(() => connectSeq(proj, e, blk(e, c), blk(e, a))).toThrow();
    expect(() => connectSeq(proj, e, blk(e, a), blk(e, c))).toThrow();
  });

  it('딱 붙은 두 블록에서 두 번 누르면 뒤 블록들이 벌어지고 선은 그대로', () => {
    const proj = newProject('시험');
    const e = proj.programs[0];
    const st = lastInChain(e.program!)!;
    const a = insertAfter(proj, e, st, { kind: 'block', vix: 'SendMessageNumeric.vix' });
    const b = insertAfter(proj, e, blk(e, a), { kind: 'block', vix: 'SendMessageNumeric.vix' });
    const ax = blk(e, a).rect.x, bx = blk(e, b).rect.x;
    expect(blk(e, a).rect.x).toBe(st.rect.x + st.rect.w);
    expect(snapNext(proj, e, blk(e, st.id))).toBe(true);
    expect(blk(e, a).rect.x).toBe(ax + SPREAD);
    expect(blk(e, b).rect.x).toBe(bx + SPREAD);
    expect(blk(e, a).terms.find((t) => t.id === 'SequenceIn')!.wire).toBeTruthy();
    // 다시 두 번 누르면 붙음
    expect(snapNext(proj, e, blk(e, st.id))).toBe(true);
    expect(blk(e, a).rect.x).toBe(ax);
  });
});

describe('루프 이름 바꾸기', () => {
  it('이름이 바뀌고 루프 끝내기 블록도 따라감, 같은 이름 · 빈 이름은 거절', () => {
    const proj = newProject('시험');
    const e = proj.programs[0];
    insertAfter(proj, e, lastInChain(e.program!)!, { kind: 'loop', vix: 'StopAfterNumberIterations.vix' });
    insertAfter(proj, e, lastInChain(e.program!)!, { kind: 'loop', vix: 'StopAfterNumberIterations.vix' });
    const loops = () => e.program!.root.nodes.filter((n) => n.kind === 'loop') as LoopNode[];
    const [a, b] = loops();
    expect(a.interrupt).toBe('01');
    expect(b.interrupt).toBe('02');
    const k = insertAt(proj, e, { loopStart: loops()[0] }, { kind: 'block', vix: 'ToggleInterrupt.vix' });
    setParam(proj, e, blk(e, k).terms.find((t) => t.canon === 'InterruptName')!, '01');
    expect(renameLoop(proj, e, loops()[0], '  바깥 루프 ')).toBe(1);
    expect(loops()[0].interrupt).toBe('바깥 루프');
    expect(blk(e, k).terms.find((t) => t.canon === 'InterruptName')!.value).toBe('바깥 루프');
    expect(() => renameLoop(proj, e, loops()[1], '바깥 루프')).toThrow(/이미/);
    expect(() => renameLoop(proj, e, loops()[1], '  ')).toThrow();
    expect(renameLoop(proj, e, loops()[1], '02')).toBe(0);
    const r = compileProgram(proj, e.file);
    expect(r.errors).toEqual([]);
    expect(new TextDecoder().decode(proj.files.get(e.file)!)).toContain('InterruptName="바깥 루프"');
  });
});

describe('팔레트 블록을 캔버스에 꺼내 두기(잇지 않음)', () => {
  it('블록 · 루프 · 스위치 · 시작 블록을 그 자리에 — 실행 순서에 안 이어져 실행은 안 되고, 컴파일은 됨', () => {
    const proj = newProject('시험');
    const e = proj.programs[0];
    const a = insertAfter(proj, e, lastInChain(e.program!)!, { kind: 'block', vix: 'SendMessageNumeric.vix' });
    setParam(proj, e, blk(e, a).terms.find((t) => t.id === 'Message Title')!, 'a');
    const loose = insertLoose(proj, e, { x: 400, y: 300 }, { kind: 'block', vix: 'SendMessageNumeric.vix' });
    setParam(proj, e, blk(e, loose).terms.find((t) => t.id === 'Message Title')!, 'loose');
    const lb = blk(e, loose);
    expect([lb.rect.x, lb.rect.y]).toEqual([400, 300]);
    expect(lb.terms.find((t) => t.id === 'SequenceIn')?.wire).toBeFalsy();
    const lp = insertLoose(proj, e, { x: 100, y: 500 }, { kind: 'loop', vix: 'StopAfterNumberIterations.vix' });
    const sw = insertLoose(proj, e, { x: 600, y: 500 }, { kind: 'switch', vix: 'CaseSelector_Boolean.vix' });
    const st = insertLoose(proj, e, { x: 0, y: 800 }, { kind: 'start', vix: 'StartBlock.vix' });
    const ids = e.program!.root.nodes.map((n) => n.id);
    for (const id of [loose, lp, sw, st]) expect(ids).toContain(id);
    const res = compileProgram(proj, e.file);
    expect(res.errors).toEqual([]);
    const vm = new Vm(res.rbf!);
    vm.run(20000);
    expect(vm.sent.map((x) => x.name)).toEqual(['a']);
  });
});

describe('데이지체인 — 포트의 브릭 번호가 모터 명령의 층으로', () => {
  it("'2.B' 는 층 1, '4.A+D' 는 층 3, '1.C' 는 층 0", () => {
    const proj = newProject('시험');
    const e = proj.programs[0];
    let at = lastInChain(e.program!)!;
    const put = (vix: string, port: string) => {
      const id = insertAfter(proj, e, at, { kind: 'block', vix });
      const b = blk(e, id);
      const t = b.terms.find((x) => /^(Port|Ports|MotorPort)$/.test(x.id))!;
      setParam(proj, e, t, port);
      at = blk(e, id);
    };
    put('MotorTime.vix', '2.B');
    put('MoveTime.vix', '4.A+D');
    put('MotorTime.vix', '1.C');
    const res = compileProgram(proj, e.file);
    expect(res.errors).toEqual([]);
    const vm = new Vm(res.rbf!);
    // 모터마다 300ms 도는 것처럼 — 어느 브릭이든 시작한 뒤 300ms 동안 바쁨
    const since = new Map<string, number>();
    vm.io = { hw: () => undefined, busy: (name: string, a: (number | string)[]) => {
      if (name !== 'OUTPUT_READY') return false;
      const k = `${a[0]}:${a[1]}`;
      if (!since.has(k)) since.set(k, vm.now);
      return vm.now - since.get(k)! < 300;
    } } as never;
    vm.run(200000);
    const firsts = vm.outputs.filter((o) => o.name !== 'OUTPUT_READY');
    const layers = (nos: number) => [...new Set(firsts.filter((o) => o.nos === nos).map((o) => o.layer))];
    expect(layers(2)).toEqual([1]); // B
    expect(layers(9)).toEqual([3]); // A+D
    expect(layers(4)).toEqual([0]); // C
    // 브릭 2 모터가 끝난 뒤에 다음 블록 (펌웨어 OUTPUT_READY 는 데이지 브릭을 기다리지 않아 OUTPUT_TEST 되풀이)
    const t1 = firsts.find((o) => o.layer === 1)!.t;
    const t3 = firsts.find((o) => o.layer === 3)!.t;
    expect(t3).toBeGreaterThan(t1 + 100);
  });
});

describe('갈라진 실행 순서에서 한 가지만 끊기', () => {
  it('a → b · a → c 에서 c 가지만 끊으면 b 는 그대로 이어져 실행', () => {
    const proj = newProject('시험');
    const e = proj.programs[0];
    const ids: string[] = [];
    for (const name of ['a', 'b', 'c']) {
      const id = insertAfter(proj, e, lastInChain(e.program!)!, { kind: 'block', vix: 'SendMessageNumeric.vix' });
      setParam(proj, e, blk(e, id).terms.find((t) => t.id === 'Message Title')!, name);
      ids.push(id);
    }
    const [a, b, c] = ids;
    connectSeq(proj, e, blk(e, a), blk(e, c));
    const wid = blk(e, a).terms.find((t) => t.id === 'SequenceOut')!.wire!;
    cutWire(proj, e, wid, blk(e, c));
    expect(blk(e, b).terms.find((t) => t.id === 'SequenceIn')!.wire).toBeTruthy();
    expect(blk(e, c).terms.find((t) => t.id === 'SequenceIn')!.wire).toBeFalsy();
    expect(compileProgram(proj, e.file).errors).toEqual([]);
    let vm = vmOf(proj, e);
    vm.run(20000);
    expect(vm.sent.map((x) => x.name)).toEqual(['a', 'b']);
    // 다시 갈라 놓고 b 가지만 끊기
    connectSeq(proj, e, blk(e, a), blk(e, c));
    const wid2 = blk(e, a).terms.find((t) => t.id === 'SequenceOut')!.wire!;
    cutWire(proj, e, wid2, blk(e, b));
    expect(blk(e, b).terms.find((t) => t.id === 'SequenceIn')!.wire).toBeFalsy();
    expect(blk(e, c).terms.find((t) => t.id === 'SequenceIn')!.wire).toBeTruthy();
    vm = vmOf(proj, e);
    vm.run(20000);
    expect(vm.sent.map((x) => x.name)).toEqual(['a', 'c']);
  });
});
