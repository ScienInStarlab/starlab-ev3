// 파이썬에서 쓸 수 있는 것들의 이름 · 인자 · 돌려주는 값 — Pybricks(EV3) 이름을 따름.
// 컴파일러 · 자동 완성 · API 안내서가 모두 이 표를 본다.
export type Ret = 'int' | 'float' | 'bool' | 'str' | 'color' | 'buttons' | 'none' | 'special';

/** 인자 이름들('=' 이 붙으면 없어도 됨, '*' 이면 개수 자유) · 돌려주는 값 */
export const API: Record<string, [string, Ret]> = {
  EV3Brick: ['', 'special'],
  Motor: ['port,positive_direction=', 'special'],
  TouchSensor: ['port', 'special'],
  ColorSensor: ['port', 'special'],
  UltrasonicSensor: ['port', 'special'],
  InfraredSensor: ['port', 'special'],
  GyroSensor: ['port,positive_direction=', 'special'],
  DriveBase: ['left_motor,right_motor,wheel_diameter,axle_track', 'special'],
  StopWatch: ['', 'special'],

  'Motor.run': ['speed', 'none'],
  'Motor.run_time': ['speed,time,then=,wait=', 'none'],
  'Motor.run_angle': ['speed,rotation_angle,then=,wait=', 'none'],
  'Motor.run_target': ['speed,target_angle,then=,wait=', 'none'],
  'Motor.run_until_stalled': ['speed,then=', 'int'],
  'Motor.dc': ['duty', 'none'],
  'Motor.stop': ['', 'none'],
  'Motor.brake': ['', 'none'],
  'Motor.hold': ['', 'none'],
  'Motor.angle': ['', 'int'],
  'Motor.speed': ['', 'int'],
  'Motor.reset_angle': ['angle=', 'none'],

  'DriveBase.straight': ['distance,then=,wait=', 'none'],
  'DriveBase.turn': ['angle,then=,wait=', 'none'],
  'DriveBase.drive': ['speed,turn_rate', 'none'],
  'DriveBase.stop': ['', 'none'],
  'DriveBase.brake': ['', 'none'],
  'DriveBase.distance': ['', 'int'],
  'DriveBase.angle': ['', 'int'],
  'DriveBase.reset': ['', 'none'],
  'DriveBase.settings': ['straight_speed=,turn_rate=', 'none'],

  'TouchSensor.pressed': ['', 'bool'],
  'ColorSensor.color': ['', 'color'],
  'ColorSensor.reflection': ['', 'int'],
  'ColorSensor.ambient': ['', 'int'],
  'UltrasonicSensor.distance': ['', 'int'],
  'UltrasonicSensor.presence': ['', 'bool'],
  'InfraredSensor.distance': ['', 'int'],
  'GyroSensor.angle': ['', 'int'],
  'GyroSensor.speed': ['', 'int'],
  'GyroSensor.reset_angle': ['angle=', 'none'],

  'Buttons.pressed': ['', 'buttons'],
  'Screen.print': ['*', 'none'],
  'Screen.clear': ['', 'none'],
  'Screen.draw_text': ['x,y,text,text_color=', 'none'],
  'Screen.draw_line': ['x1,y1,x2,y2,color=', 'none'],
  'Screen.draw_box': ['x1,y1,x2,y2,fill=,color=', 'none'],
  'Screen.draw_circle': ['x,y,r,fill=,color=', 'none'],
  'Screen.draw_pixel': ['x,y,color=', 'none'],
  'Screen.load_image': ['source', 'none'],
  'Screen.draw_image': ['x,y,source', 'none'],
  'Speaker.beep': ['frequency=,duration=', 'none'],
  'Speaker.play_notes': ['notes,tempo=', 'none'],
  'Speaker.play_file': ['file', 'none'],
  'Speaker.set_volume': ['volume', 'none'],
  'Light.on': ['color', 'none'],
  'Light.off': ['', 'none'],

  'StopWatch.time': ['', 'int'],
  'StopWatch.reset': ['', 'none'],
  'StopWatch.pause': ['', 'none'],
  'StopWatch.resume': ['', 'none'],

  Thread: ['target,args=,daemon=', 'special'],
  'Thread.start': ['', 'none'],
  'Thread.join': ['', 'none'],
  'Thread.is_alive': ['', 'bool'],

  'tools.wait': ['time', 'none'],
  'time.sleep': ['seconds', 'none'],
  'time.time': ['', 'float'],

  'random.randint': ['a,b', 'int'],
  'random.random': ['', 'float'],
  'random.choice': ['seq', 'special'],

  'math.sqrt': ['x', 'float'],
  'math.sin': ['x', 'float'],
  'math.cos': ['x', 'float'],
  'math.tan': ['x', 'float'],
  'math.asin': ['x', 'float'],
  'math.acos': ['x', 'float'],
  'math.atan': ['x', 'float'],
  'math.atan2': ['y,x', 'float'],
  'math.degrees': ['x', 'float'],
  'math.radians': ['x', 'float'],
  'math.floor': ['x', 'int'],
  'math.ceil': ['x', 'int'],
  'math.fabs': ['x', 'float'],
  'math.exp': ['x', 'float'],
  'math.log': ['x', 'float'],
  'math.log10': ['x', 'float'],

  'builtin.print': ['*', 'none'],
  'builtin.abs': ['x', 'special'],
  'builtin.min': ['*', 'special'],
  'builtin.max': ['*', 'special'],
  'builtin.sum': ['seq', 'special'],
  'builtin.round': ['x,ndigits=', 'special'],
  'builtin.int': ['x', 'int'],
  'builtin.float': ['x', 'float'],
  'builtin.str': ['x', 'str'],
  'builtin.bool': ['x', 'bool'],
  'builtin.len': ['x', 'int'],
  'builtin.any': ['x', 'bool'],
  'builtin.range': ['*', 'special'],
  'builtin.list': ['x', 'special'],
  'builtin.dict': ['', 'special'],
  'builtin.set': ['x=', 'special'],
  'builtin.sorted': ['iterable,key=,reverse=', 'special'],

  'list.append': ['x', 'none'],
  'list.pop': ['index=', 'special'],
  'list.clear': ['', 'none'],
  'list.sort': ['key=,reverse=', 'none'],

  'dict.get': ['key,default', 'special'],
  'dict.keys': ['', 'special'],
  'dict.values': ['', 'special'],
  'dict.items': ['', 'special'],
  'dict.pop': ['key,default=', 'special'],
  'dict.update': ['other', 'none'],
  'dict.clear': ['', 'none'],

  'set.add': ['x', 'none'],
  'set.remove': ['x', 'none'],
  'set.discard': ['x', 'none'],
  'set.update': ['other', 'none'],
  'set.clear': ['', 'none'],
};

/** 모듈 → 가져올 수 있는 이름(짧은 이름 → 표 안 이름) */
export const MODULES: Record<string, Record<string, string>> = {
  'pybricks.hubs': { EV3Brick: 'EV3Brick' },
  'pybricks.ev3devices': {
    Motor: 'Motor',
    TouchSensor: 'TouchSensor',
    ColorSensor: 'ColorSensor',
    UltrasonicSensor: 'UltrasonicSensor',
    InfraredSensor: 'InfraredSensor',
    GyroSensor: 'GyroSensor',
  },
  'pybricks.parameters': { Port: 'Port', Stop: 'Stop', Direction: 'Direction', Button: 'Button', Color: 'Color' },
  'pybricks.tools': { wait: 'tools.wait', StopWatch: 'StopWatch' },
  'pybricks.robotics': { DriveBase: 'DriveBase' },
  'pybricks.media.ev3dev': { SoundFile: 'SoundFile', ImageFile: 'ImageFile' },
  threading: { Thread: 'Thread' },
  math: Object.fromEntries([...Object.keys(API).filter((k) => k.startsWith('math.')).map((k) => [k.slice(5), k]), ['pi', 'math.pi'], ['e', 'math.e']]),
  random: { randint: 'random.randint', random: 'random.random', choice: 'random.choice' },
  time: { sleep: 'time.sleep', time: 'time.time' },
};

/** 고르는 값 — 컬러는 센서 번호, 버튼은 펌웨어 번호 */
export const ENUMS: Record<string, Record<string, number>> = {
  Port: { A: 0, B: 1, C: 2, D: 3, S1: 10, S2: 11, S3: 12, S4: 13 },
  Stop: { COAST: 0, BRAKE: 1, HOLD: 2 },
  Direction: { CLOCKWISE: 1, COUNTERCLOCKWISE: -1 },
  Button: { UP: 1, CENTER: 2, DOWN: 3, RIGHT: 4, LEFT: 5 },
  Color: { BLACK: 1, BLUE: 2, GREEN: 3, YELLOW: 4, RED: 5, WHITE: 6, BROWN: 7, ORANGE: 8 },
};
/** SoundFile.HELLO · ImageFile.HAPPY — 이름은 이 컴퓨터의 소리 · 그림 보관함에서 찾음 */
export const MEDIA: Record<string, 'rsf' | 'rgf'> = { SoundFile: 'rsf', ImageFile: 'rgf' };
/** ev3.screen 처럼 브릭에 붙은 것들 */
export const BRICK_PARTS: Record<string, string> = { screen: 'Screen', speaker: 'Speaker', light: 'Light', buttons: 'Buttons' };
export const BUILTINS = Object.keys(API).filter((k) => k.startsWith('builtin.')).map((k) => k.slice(8));

/** 어느 모듈에서 가져오는지 */
export function moduleOf(name: string): string | undefined {
  return Object.keys(MODULES).find((m) => m.startsWith('pybricks') && name in MODULES[m]) ?? Object.keys(MODULES).find((m) => name in MODULES[m]);
}
