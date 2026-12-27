// 스파이크 워드 블록 목록 — 스파이크 앱(SPIKE App 3) 파일에 실제로 쓰인 블록 이름(opcode) · 입력 · 칸 그대로.
// 블록 모양 · 글은 우리 것, 아이콘은 직접 그림(icons.ts). 이름이 같아야 .llsp3 를 스파이크 앱에서 그대로 엶.
import { L } from '../../i18n';

export type Shape = 'hat' | 'stack' | 'cap' | 'reporter' | 'bool' | 'c' | 'c2';
export type Cat = 'motor' | 'move' | 'light' | 'sound' | 'events' | 'control' | 'sensors' | 'operators' | 'variables' | 'myblocks';

export type Arg =
  | { k: 'menu'; name: string; menu: string } // 입력 + 메뉴 그림자 블록
  | { k: 'num'; name: string; def: string; prim?: number } // 입력 + 숫자 그림자 (prim = sb3 숫자 종류 4~8)
  | { k: 'text'; name: string; def: string } // 입력 + 글 그림자
  | { k: 'bool'; name: string } // 조건 칸
  | { k: 'field'; name: string; opts: [string, string][] } // 블록 안 고르기
  | { k: 'var'; name: string }; // 변수 고르기

export interface BlockDef {
  op: string;
  cat: Cat;
  shape: Shape;
  /** %1 %2 … = args 순서 */
  ko: string;
  en: string;
  args: Arg[];
  /** 블록 앞 아이콘 이름 (icons.ts) */
  icon?: string;
  /** 도구 상자에 안 보임 (열기 · 저장만) */
  hidden?: boolean;
}

/** 메뉴 그림자 블록 — 칸 이름은 'field_' + opcode */
export interface MenuDef {
  op: string;
  cat: Cat;
  kind: 'ports' | 'port' | 'rotdir' | 'movedir' | 'color' | 'lightcolor' | 'evcolor' | 'piano' | 'matrix' | 'angle' | 'lightdir' | 'steer' | 'pair' | 'tilt' | 'pixel' | 'leds' | 'number' | 'orient';
  def: string;
  /** 칸 이름 (없으면 'field_' + op) */
  field?: string;
}

export const MENUS: MenuDef[] = [
  { op: 'flippermotor_multiple-port-selector', cat: 'motor', kind: 'ports', def: 'A' },
  { op: 'flippermotor_single-motor-selector', cat: 'motor', kind: 'port', def: 'A' },
  { op: 'flippermotor_custom-icon-direction', cat: 'motor', kind: 'rotdir', def: 'clockwise' },
  { op: 'flippermotor_custom-angle', cat: 'motor', kind: 'angle', def: '0' },
  { op: 'flippermoremotor_multiple-port-selector', cat: 'motor', kind: 'ports', def: 'A' },
  { op: 'flippermoremotor_single-motor-selector', cat: 'motor', kind: 'port', def: 'A' },
  { op: 'flippermove_custom-icon-direction', cat: 'move', kind: 'movedir', def: 'forward' },
  { op: 'flipperlight_matrix-5x5-brightness-image', cat: 'light', kind: 'matrix', def: '9909999099000009000909990' },
  { op: 'flipperlight_color-selector-vertical', cat: 'light', kind: 'lightcolor', def: '9' },
  { op: 'flipperlight_custom-icon-direction', cat: 'light', kind: 'lightdir', def: 'clockwise' },
  { op: 'flippersound_custom-piano', cat: 'sound', kind: 'piano', def: '60' },
  { op: 'flippersensors_color-sensor-selector', cat: 'sensors', kind: 'port', def: 'A' },
  { op: 'flippersensors_color-selector', cat: 'sensors', kind: 'color', def: '9' },
  { op: 'flippersensors_distance-sensor-selector', cat: 'sensors', kind: 'port', def: 'A' },
  { op: 'flippersensors_force-sensor-selector', cat: 'sensors', kind: 'port', def: 'A' },
  { op: 'flipperevents_force-sensor-selector', cat: 'events', kind: 'port', def: 'A' },
  { op: 'flipperevents_color-sensor-selector', cat: 'events', kind: 'port', def: 'A' },
  { op: 'flipperevents_distance-sensor-selector', cat: 'events', kind: 'port', def: 'A' },
  { op: 'flipperevents_color-selector', cat: 'events', kind: 'evcolor', def: '9' },
  { op: 'flipperevents_custom-tilted', cat: 'events', kind: 'tilt', def: '1' },
  { op: 'flippermove_rotation-wheel', cat: 'move', kind: 'steer', def: '30' },
  { op: 'flippermove_movement-port-selector', cat: 'move', kind: 'pair', def: 'AB' },
  { op: 'flippermove_custom-set-move-distance-number', cat: 'move', kind: 'number', def: '17.5' },
  { op: 'flippersensors_custom-tilted', cat: 'sensors', kind: 'tilt', def: '1' },
  { op: 'flipperlight_matrix-pixel-index', cat: 'light', kind: 'pixel', def: '1' },
  { op: 'flipperlight_distance-sensor-selector', cat: 'light', kind: 'port', def: 'A' },
  { op: 'flipperlight_led-selector', cat: 'light', kind: 'leds', def: '100 100 100 100' },
  { op: 'flipperlight_menu_orientation', cat: 'light', kind: 'orient', def: '1', field: 'orientation' },
];

export const menuField = (m: MenuDef) => m.field ?? `field_${m.op}`;

const unit = (o: [string, string, string][]): [string, string][] => o.map(([v, ko, en]) => [L(ko, en), v]);
const DIST_UNIT = unit([['%', '%', '%'], ['cm', 'cm', 'cm'], ['inches', '인치', 'inches']]);
const CMP = unit([['<', '<', '<'], ['=', '=', '='], ['>', '>', '>']]);
const DCMP = unit([['<', '보다 가까움', 'closer than'], ['>', '보다 멂', 'farther than'], ['=', '에 딱 맞음', 'exactly at']]);
const FACE = unit([['front', '앞면', 'front'], ['back', '뒷면', 'back'], ['up', '윗면', 'top'], ['down', '아랫면', 'bottom'], ['rightside', '오른쪽 면', 'right side'], ['leftside', '왼쪽 면', 'left side']]);
const GEST = unit([['shake', '흔들림', 'shaken'], ['tapped', '톡 침', 'tapped'], ['freefall', '떨어짐', 'falling']]);

export const BLOCKS: BlockDef[] = [
  // ---- 모터 ----
  { op: 'flippermotor_motorTurnForDirection', cat: 'motor', shape: 'stack', icon: 'motor', ko: '%1 %2 방향으로 %3 %4 돌리기', en: '%1 run %2 for %3 %4',
    args: [{ k: 'menu', name: 'PORT', menu: 'flippermotor_multiple-port-selector' }, { k: 'menu', name: 'DIRECTION', menu: 'flippermotor_custom-icon-direction' }, { k: 'num', name: 'VALUE', def: '1' },
      { k: 'field', name: 'UNIT', opts: unit([['rotations', '바퀴', 'rotations'], ['degrees', '도', 'degrees'], ['seconds', '초', 'seconds']]) }] },
  { op: 'flippermotor_motorGoDirectionToPosition', cat: 'motor', shape: 'stack', icon: 'motor', ko: '%1 %2 으로 %3 위치로 가기', en: '%1 go %2 to position %3',
    args: [{ k: 'menu', name: 'PORT', menu: 'flippermotor_multiple-port-selector' },
      { k: 'field', name: 'DIRECTION', opts: unit([['shortest', '가까운 쪽', 'shortest path'], ['clockwise', '시계 방향', 'clockwise'], ['counterclockwise', '반시계 방향', 'counterclockwise']]) },
      { k: 'menu', name: 'POSITION', menu: 'flippermotor_custom-angle' }] },
  { op: 'flippermotor_motorStartDirection', cat: 'motor', shape: 'stack', icon: 'motor', ko: '%1 %2 방향으로 돌리기 시작', en: '%1 start motor %2',
    args: [{ k: 'menu', name: 'PORT', menu: 'flippermotor_multiple-port-selector' }, { k: 'menu', name: 'DIRECTION', menu: 'flippermotor_custom-icon-direction' }] },
  { op: 'flippermotor_motorStop', cat: 'motor', shape: 'stack', icon: 'motor', ko: '%1 모터 멈추기', en: '%1 stop motor',
    args: [{ k: 'menu', name: 'PORT', menu: 'flippermotor_multiple-port-selector' }] },
  { op: 'flippermotor_motorSetSpeed', cat: 'motor', shape: 'stack', icon: 'motor', ko: '%1 속도를 %2 % 로 정하기', en: '%1 set speed to %2 %',
    args: [{ k: 'menu', name: 'PORT', menu: 'flippermotor_multiple-port-selector' }, { k: 'num', name: 'SPEED', def: '75' }] },
  { op: 'flippermotor_absolutePosition', cat: 'motor', shape: 'reporter', icon: 'motor', ko: '%1 위치', en: '%1 position',
    args: [{ k: 'menu', name: 'PORT', menu: 'flippermotor_single-motor-selector' }] },
  // 더 많은 모터 (스파이크 앱 '확장' 모터)
  { op: 'flippermoremotor_motorGoToRelativePosition', cat: 'motor', shape: 'stack', icon: 'motor2', ko: '%1 %2 위치로 %3 % 속도로 가기', en: '%1 go to relative position %2 at %3 % speed',
    args: [{ k: 'menu', name: 'PORT', menu: 'flippermoremotor_multiple-port-selector' }, { k: 'num', name: 'POSITION', def: '0' }, { k: 'num', name: 'SPEED', def: '75' }] },
  { op: 'flippermoremotor_motorSetDegreeCounted', cat: 'motor', shape: 'stack', icon: 'motor2', ko: '%1 상대 위치를 %2 로 정하기', en: '%1 set relative position to %2',
    args: [{ k: 'menu', name: 'PORT', menu: 'flippermoremotor_multiple-port-selector' }, { k: 'num', name: 'VALUE', def: '0' }] },
  { op: 'flippermoremotor_motorSetStopMethod', cat: 'motor', shape: 'stack', icon: 'motor2', ko: '%1 멈출 때 %2', en: '%1 set stopping to %2',
    args: [{ k: 'menu', name: 'PORT', menu: 'flippermoremotor_multiple-port-selector' },
      { k: 'field', name: 'STOP', opts: unit([['1', '브레이크', 'brake'], ['2', '버티기', 'hold position'], ['0', '풀기', 'coast']]) }] },
  { op: 'flippermoremotor_position', cat: 'motor', shape: 'reporter', icon: 'motor2', ko: '%1 상대 위치', en: '%1 relative position',
    args: [{ k: 'menu', name: 'PORT', menu: 'flippermoremotor_single-motor-selector' }] },

  // ---- 움직이기 ----
  { op: 'flippermove_move', cat: 'move', shape: 'stack', icon: 'move', ko: '%1 쪽으로 %2 %3 움직이기', en: 'move %1 for %2 %3',
    args: [{ k: 'menu', name: 'DIRECTION', menu: 'flippermove_custom-icon-direction' }, { k: 'num', name: 'VALUE', def: '10' },
      { k: 'field', name: 'UNIT', opts: unit([['cm', 'cm', 'cm'], ['inches', '인치', 'inches'], ['rotations', '바퀴', 'rotations'], ['degrees', '도', 'degrees'], ['seconds', '초', 'seconds']]) }] },

  { op: 'flippermove_steer', cat: 'move', shape: 'stack', icon: 'move', ko: '%1 방향으로 %2 %3 움직이기', en: 'move %1 for %2 %3',
    args: [{ k: 'menu', name: 'STEERING', menu: 'flippermove_rotation-wheel' }, { k: 'num', name: 'VALUE', def: '10' }, { k: 'field', name: 'UNIT', opts: unit([['rotations', '바퀴', 'rotations'], ['degrees', '도', 'degrees'], ['seconds', '초', 'seconds']]) }] },
  { op: 'flippermove_startSteer', cat: 'move', shape: 'stack', icon: 'move', ko: '%1 방향으로 움직이기 시작', en: 'start moving %1',
    args: [{ k: 'menu', name: 'STEERING', menu: 'flippermove_rotation-wheel' }] },
  { op: 'flippermove_stopMove', cat: 'move', shape: 'stack', icon: 'move', ko: '움직이기 멈추기', en: 'stop moving', args: [] },
  { op: 'flippermove_movementSpeed', cat: 'move', shape: 'stack', icon: 'move', ko: '움직이는 속도를 %1 % 로', en: 'set movement speed to %1 %', args: [{ k: 'num', name: 'SPEED', def: '50' }] },
  { op: 'flippermove_setMovementPair', cat: 'move', shape: 'stack', icon: 'move', ko: '움직이는 모터를 %1 로', en: 'set movement motors to %1', args: [{ k: 'menu', name: 'PAIR', menu: 'flippermove_movement-port-selector' }] },
  { op: 'flippermove_setDistance', cat: 'move', shape: 'stack', icon: 'move', ko: '모터 1 바퀴 = %1 %2', en: 'set 1 motor rotation to %1 %2',
    args: [{ k: 'menu', name: 'DISTANCE', menu: 'flippermove_custom-set-move-distance-number' }, { k: 'field', name: 'UNIT', opts: unit([['cm', 'cm', 'cm'], ['inches', '인치', 'inches']]) }] },
  { op: 'flippermoremove_startDualSpeed', cat: 'move', shape: 'stack', icon: 'move', ko: '왼쪽 %1 % 오른쪽 %2 % 로 움직이기 시작', en: 'start moving at %1 % %2 % speed',
    args: [{ k: 'num', name: 'LEFT', def: '50' }, { k: 'num', name: 'RIGHT', def: '50' }] },

  // ---- 빛 ----
  { op: 'flipperlight_lightDisplayImageOnForTime', cat: 'light', shape: 'stack', icon: 'light', ko: '%1 을 %2 초 동안 켜기', en: 'turn on %1 for %2 seconds',
    args: [{ k: 'menu', name: 'MATRIX', menu: 'flipperlight_matrix-5x5-brightness-image' }, { k: 'num', name: 'VALUE', def: '2' }] },
  { op: 'flipperlight_lightDisplayImageOn', cat: 'light', shape: 'stack', icon: 'light', ko: '%1 켜기', en: 'turn on %1',
    args: [{ k: 'menu', name: 'MATRIX', menu: 'flipperlight_matrix-5x5-brightness-image' }] },
  { op: 'flipperlight_lightDisplayText', cat: 'light', shape: 'stack', icon: 'light', ko: '%1 글자 쓰기', en: 'write %1',
    args: [{ k: 'text', name: 'TEXT', def: 'Hello' }] },
  { op: 'flipperlight_lightDisplayOff', cat: 'light', shape: 'stack', icon: 'light', ko: '화면 끄기', en: 'turn off pixels', args: [] },
  { op: 'flipperlight_lightDisplayRotate', cat: 'light', shape: 'stack', icon: 'light', ko: '화면을 %1 방향으로 돌리기', en: 'rotate %1',
    args: [{ k: 'menu', name: 'DIRECTION', menu: 'flipperlight_custom-icon-direction' }] },
  { op: 'flipperlight_lightDisplaySetOrientation', cat: 'light', shape: 'stack', icon: 'light', ko: '화면 방향을 %1 로', en: 'set orientation to %1', args: [{ k: 'menu', name: 'ORIENTATION', menu: 'flipperlight_menu_orientation' }] },
  { op: 'flipperlight_lightDisplaySetBrightness', cat: 'light', shape: 'stack', icon: 'light', ko: '점 밝기를 %1 % 로', en: 'set pixel brightness to %1 %', args: [{ k: 'num', name: 'BRIGHTNESS', def: '75' }] },
  { op: 'flipperlight_lightDisplaySetPixel', cat: 'light', shape: 'stack', icon: 'light', ko: '점 %1 , %2 을 %3 % 로', en: 'set pixel at %1 , %2 to %3 %',
    args: [{ k: 'menu', name: 'X', menu: 'flipperlight_matrix-pixel-index' }, { k: 'menu', name: 'Y', menu: 'flipperlight_matrix-pixel-index' }, { k: 'num', name: 'BRIGHTNESS', def: '100' }] },
  { op: 'flipperlight_ultrasonicLightUp', cat: 'light', shape: 'stack', icon: 'distance', ko: '%1 거리 센서 불 %2', en: '%1 light up %2',
    args: [{ k: 'menu', name: 'PORT', menu: 'flipperlight_distance-sensor-selector' }, { k: 'menu', name: 'VALUE', menu: 'flipperlight_led-selector' }] },
  { op: 'flipperlight_centerButtonLight', cat: 'light', shape: 'stack', icon: 'button', ko: '가운데 단추 불을 %1 으로', en: 'set Center Button light to %1',
    args: [{ k: 'menu', name: 'COLOR', menu: 'flipperlight_color-selector-vertical' }] },

  // ---- 소리 ----
  { op: 'flippersound_beepForTime', cat: 'sound', shape: 'stack', icon: 'sound', ko: '%1 음을 %2 초 동안 삐', en: 'play beep %1 for %2 seconds',
    args: [{ k: 'menu', name: 'NOTE', menu: 'flippersound_custom-piano' }, { k: 'num', name: 'DURATION', def: '0.2' }] },
  { op: 'flippersound_beep', cat: 'sound', shape: 'stack', icon: 'sound', ko: '%1 음 삐 시작', en: 'start beep %1',
    args: [{ k: 'menu', name: 'NOTE', menu: 'flippersound_custom-piano' }] },
  { op: 'flippersound_stopSound', cat: 'sound', shape: 'stack', icon: 'sound', ko: '모든 소리 멈추기', en: 'stop all sounds', args: [] },
  { op: 'sound_changevolumeby', cat: 'sound', shape: 'stack', icon: 'sound', ko: '소리 크기를 %1 만큼 바꾸기', en: 'change volume by %1', args: [{ k: 'num', name: 'VOLUME', def: '-10' }] },
  { op: 'sound_volume', cat: 'sound', shape: 'reporter', icon: 'sound', ko: '소리 크기', en: 'volume', args: [] },
  { op: 'sound_setvolumeto', cat: 'sound', shape: 'stack', icon: 'sound', ko: '소리 크기를 %1 % 로', en: 'set volume to %1 %',
    args: [{ k: 'num', name: 'VOLUME', def: '100' }] },

  // ---- 이벤트 ----
  { op: 'flipperevents_whenProgramStarts', cat: 'events', shape: 'hat', icon: 'start', ko: '프로그램이 시작되면', en: 'when program starts', args: [] },
  { op: 'flipperevents_whenButton', cat: 'events', shape: 'hat', icon: 'button', ko: '%1 단추가 %2 때', en: 'when %1 button %2',
    args: [{ k: 'field', name: 'BUTTON', opts: unit([['left', '왼쪽', 'Left'], ['right', '오른쪽', 'Right']]) }, { k: 'field', name: 'EVENT', opts: unit([['pressed', '눌렸을', 'pressed'], ['released', '떼어졌을', 'released']]) }] },
  { op: 'flipperevents_whenPressed', cat: 'events', shape: 'hat', icon: 'force', ko: '%1 힘 센서가 %2 때', en: 'when %1 is %2',
    args: [{ k: 'menu', name: 'PORT', menu: 'flipperevents_force-sensor-selector' }, { k: 'field', name: 'OPTION', opts: unit([['pressed', '눌렸을', 'pressed'], ['hardpressed', '세게 눌렸을', 'hard-pressed'], ['released', '떼어졌을', 'released']]) }] },
  { op: 'flipperevents_whenColor', cat: 'events', shape: 'hat', icon: 'color', ko: '%1 색이 %2 일 때', en: 'when %1 is color %2',
    args: [{ k: 'menu', name: 'PORT', menu: 'flipperevents_color-sensor-selector' }, { k: 'menu', name: 'OPTION', menu: 'flipperevents_color-selector' }] },
  { op: 'flipperevents_whenDistance', cat: 'events', shape: 'hat', icon: 'distance', ko: '%1 이 %2 %3 %4 일 때', en: 'when %1 is %2 %3 %4',
    args: [{ k: 'menu', name: 'PORT', menu: 'flipperevents_distance-sensor-selector' }, { k: 'field', name: 'COMPARATOR', opts: DCMP }, { k: 'num', name: 'VALUE', def: '8' }, { k: 'field', name: 'UNIT', opts: DIST_UNIT }] },
  { op: 'flipperevents_whenTilted', cat: 'events', shape: 'hat', icon: 'hub', ko: '허브가 %1 기울었을 때', en: 'when hub tilted %1', args: [{ k: 'menu', name: 'VALUE', menu: 'flipperevents_custom-tilted' }] },
  { op: 'flipperevents_whenOrientation', cat: 'events', shape: 'hat', icon: 'hub', ko: '허브 %1 이 위로 올 때', en: 'when %1 is up', args: [{ k: 'field', name: 'VALUE', opts: FACE }] },
  { op: 'flipperevents_whenGesture', cat: 'events', shape: 'hat', icon: 'hub', ko: '허브가 %1 때', en: 'when hub is %1', args: [{ k: 'field', name: 'EVENT', opts: GEST }] },
  { op: 'flipperevents_whenTimer', cat: 'events', shape: 'hat', icon: 'timer', ko: '타이머가 %1 보다 클 때', en: 'when timer > %1', args: [{ k: 'num', name: 'VALUE', def: '10' }] },
  { op: 'flipperevents_whenCondition', cat: 'events', shape: 'hat', ko: '%1 일 때', en: 'when %1', args: [{ k: 'bool', name: 'CONDITION' }] },
  { op: 'event_whenbroadcastreceived', cat: 'events', shape: 'hat', ko: '%1 신호를 받았을 때', en: 'when I receive %1',
    args: [{ k: 'field', name: 'BROADCAST_OPTION', opts: [] }] },
  { op: 'event_broadcast', cat: 'events', shape: 'stack', ko: '%1 신호 보내기', en: 'broadcast %1',
    args: [{ k: 'text', name: 'BROADCAST_INPUT', def: 'message1' }] },

  // ---- 제어 ----
  { op: 'control_wait', cat: 'control', shape: 'stack', ko: '%1 초 기다리기', en: 'wait %1 seconds', args: [{ k: 'num', name: 'DURATION', def: '1', prim: 5 }] },
  { op: 'control_repeat', cat: 'control', shape: 'c', ko: '%1 번 되풀이', en: 'repeat %1', args: [{ k: 'num', name: 'TIMES', def: '10', prim: 6 }] },
  { op: 'control_forever', cat: 'control', shape: 'c', ko: '계속 되풀이', en: 'forever', args: [] },
  { op: 'control_if', cat: 'control', shape: 'c', ko: '만약 %1 이면', en: 'if %1 then', args: [{ k: 'bool', name: 'CONDITION' }] },
  { op: 'control_if_else', cat: 'control', shape: 'c2', ko: '만약 %1 이면', en: 'if %1 then', args: [{ k: 'bool', name: 'CONDITION' }] },
  { op: 'control_wait_until', cat: 'control', shape: 'stack', ko: '%1 까지 기다리기', en: 'wait until %1', args: [{ k: 'bool', name: 'CONDITION' }] },
  { op: 'control_repeat_until', cat: 'control', shape: 'c', ko: '%1 까지 되풀이', en: 'repeat until %1', args: [{ k: 'bool', name: 'CONDITION' }] },
  { op: 'flippercontrol_stopOtherStacks', cat: 'control', shape: 'stack', ko: '다른 줄 멈추기', en: 'stop other stacks', args: [] },
  { op: 'flippercontrol_stop', cat: 'control', shape: 'cap', ko: '%1 멈추기', en: 'stop %1',
    args: [{ k: 'field', name: 'STOP_OPTION', opts: unit([['all', '모두', 'all'], ['this stack', '이 줄', 'this stack'], ['program', '프로그램 (끝내기)', 'and exit program']]) }] },

  // ---- 센서 ----
  { op: 'flippersensors_isColor', cat: 'sensors', shape: 'bool', icon: 'color', ko: '%1 색이 %2 인가?', en: '%1 is color %2 ?',
    args: [{ k: 'menu', name: 'PORT', menu: 'flippersensors_color-sensor-selector' }, { k: 'menu', name: 'VALUE', menu: 'flippersensors_color-selector' }] },
  { op: 'flippersensors_color', cat: 'sensors', shape: 'reporter', icon: 'color', ko: '%1 색', en: '%1 color', args: [{ k: 'menu', name: 'PORT', menu: 'flippersensors_color-sensor-selector' }] },
  { op: 'flippersensors_isReflectivity', cat: 'sensors', shape: 'bool', icon: 'color', ko: '%1 반사광 %2 %3 % ?', en: '%1 reflected light %2 %3 % ?',
    args: [{ k: 'menu', name: 'PORT', menu: 'flippersensors_color-sensor-selector' }, { k: 'field', name: 'COMPARATOR', opts: CMP }, { k: 'num', name: 'VALUE', def: '50' }] },
  { op: 'flippersensors_isDistance', cat: 'sensors', shape: 'bool', icon: 'distance', ko: '%1 이 %2 %3 %4 ?', en: '%1 is %2 %3 %4 ?',
    args: [{ k: 'menu', name: 'PORT', menu: 'flippersensors_distance-sensor-selector' }, { k: 'field', name: 'COMPARATOR', opts: DCMP }, { k: 'num', name: 'VALUE', def: '15' }, { k: 'field', name: 'UNIT', opts: DIST_UNIT }] },
  { op: 'flippersensors_reflectivity', cat: 'sensors', shape: 'reporter', icon: 'color', ko: '%1 반사광', en: '%1 reflection',
    args: [{ k: 'menu', name: 'PORT', menu: 'flippersensors_color-sensor-selector' }] },
  { op: 'flippersensors_distance', cat: 'sensors', shape: 'reporter', icon: 'distance', ko: '%1 거리 (%2)', en: '%1 distance in %2',
    args: [{ k: 'menu', name: 'PORT', menu: 'flippersensors_distance-sensor-selector' }, { k: 'field', name: 'UNIT', opts: DIST_UNIT }] },
  { op: 'flippersensors_isPressed', cat: 'sensors', shape: 'bool', icon: 'force', ko: '%1 이 %2 ?', en: '%1 is %2 ?',
    args: [{ k: 'menu', name: 'PORT', menu: 'flippersensors_force-sensor-selector' }, { k: 'field', name: 'OPTION', opts: unit([['pressed', '눌림', 'pressed'], ['hardpressed', '세게 눌림', 'hard-pressed'], ['released', '떼어짐', 'released']]) }] },
  { op: 'flippersensors_force', cat: 'sensors', shape: 'reporter', icon: 'force', ko: '%1 누른 힘 (%2)', en: '%1 pressure in %2',
    args: [{ k: 'menu', name: 'PORT', menu: 'flippersensors_force-sensor-selector' }, { k: 'field', name: 'UNIT', opts: unit([['%', '%', '%'], ['newton', '뉴턴', 'newtons']]) }] },
  { op: 'flippersensors_buttonIsPressed', cat: 'sensors', shape: 'bool', icon: 'button', ko: '%1 단추가 %2 ?', en: '%1 button %2 ?',
    args: [{ k: 'field', name: 'BUTTON', opts: unit([['left', '왼쪽', 'Left'], ['right', '오른쪽', 'Right']]) }, { k: 'field', name: 'EVENT', opts: unit([['pressed', '눌림', 'pressed'], ['released', '떼어짐', 'released']]) }] },

  { op: 'flippersensors_isTilted', cat: 'sensors', shape: 'bool', icon: 'hub', ko: '허브가 %1 기울었나?', en: 'is hub tilted %1 ?', args: [{ k: 'menu', name: 'VALUE', menu: 'flippersensors_custom-tilted' }] },
  { op: 'flippersensors_isorientation', cat: 'sensors', shape: 'bool', icon: 'hub', ko: '허브 %1 이 위인가?', en: 'is %1 up?', args: [{ k: 'field', name: 'ORIENTATION', opts: FACE }] },
  { op: 'flippersensors_ismotion', cat: 'sensors', shape: 'bool', icon: 'hub', ko: '허브가 %1 ?', en: 'is hub %1 ?', args: [{ k: 'field', name: 'MOTION', opts: GEST }] },
  { op: 'flippersensors_orientationAxis', cat: 'sensors', shape: 'reporter', icon: 'hub', ko: '%1 각도', en: '%1 angle', args: [{ k: 'field', name: 'AXIS', opts: unit([['pitch', '앞뒤 (피치)', 'pitch'], ['roll', '옆 (롤)', 'roll'], ['yaw', '회전 (요)', 'yaw']]) }] },
  { op: 'flippersensors_resetYaw', cat: 'sensors', shape: 'stack', icon: 'hub', ko: '회전 각도(요)를 0 으로', en: 'set yaw angle to 0', args: [] },
  { op: 'flippersensors_timer', cat: 'sensors', shape: 'reporter', icon: 'timer', ko: '타이머', en: 'timer', args: [] },
  { op: 'flippersensors_resetTimer', cat: 'sensors', shape: 'stack', icon: 'timer', ko: '타이머 다시 0 부터', en: 'reset timer', args: [] },
  { op: 'flippermotor_speed', cat: 'motor', shape: 'reporter', icon: 'motor', ko: '%1 속도', en: '%1 speed', args: [{ k: 'menu', name: 'PORT', menu: 'flippermotor_single-motor-selector' }] },

  // ---- 연산 ----
  { op: 'operator_add', cat: 'operators', shape: 'reporter', ko: '%1 + %2', en: '%1 + %2', args: [{ k: 'num', name: 'NUM1', def: '' }, { k: 'num', name: 'NUM2', def: '' }] },
  { op: 'operator_subtract', cat: 'operators', shape: 'reporter', ko: '%1 - %2', en: '%1 - %2', args: [{ k: 'num', name: 'NUM1', def: '' }, { k: 'num', name: 'NUM2', def: '' }] },
  { op: 'operator_multiply', cat: 'operators', shape: 'reporter', ko: '%1 × %2', en: '%1 * %2', args: [{ k: 'num', name: 'NUM1', def: '' }, { k: 'num', name: 'NUM2', def: '' }] },
  { op: 'operator_divide', cat: 'operators', shape: 'reporter', ko: '%1 ÷ %2', en: '%1 / %2', args: [{ k: 'num', name: 'NUM1', def: '' }, { k: 'num', name: 'NUM2', def: '' }] },
  { op: 'operator_random', cat: 'operators', shape: 'reporter', ko: '%1 부터 %2 사이 아무 수', en: 'pick random %1 to %2', args: [{ k: 'num', name: 'FROM', def: '1' }, { k: 'num', name: 'TO', def: '10' }] },
  { op: 'operator_gt', cat: 'operators', shape: 'bool', ko: '%1 > %2', en: '%1 > %2', args: [{ k: 'text', name: 'OPERAND1', def: '' }, { k: 'text', name: 'OPERAND2', def: '50' }] },
  { op: 'operator_lt', cat: 'operators', shape: 'bool', ko: '%1 < %2', en: '%1 < %2', args: [{ k: 'text', name: 'OPERAND1', def: '' }, { k: 'text', name: 'OPERAND2', def: '50' }] },
  { op: 'operator_equals', cat: 'operators', shape: 'bool', ko: '%1 = %2', en: '%1 = %2', args: [{ k: 'text', name: 'OPERAND1', def: '' }, { k: 'text', name: 'OPERAND2', def: '50' }] },
  { op: 'operator_and', cat: 'operators', shape: 'bool', ko: '%1 그리고 %2', en: '%1 and %2', args: [{ k: 'bool', name: 'OPERAND1' }, { k: 'bool', name: 'OPERAND2' }] },
  { op: 'operator_or', cat: 'operators', shape: 'bool', ko: '%1 또는 %2', en: '%1 or %2', args: [{ k: 'bool', name: 'OPERAND1' }, { k: 'bool', name: 'OPERAND2' }] },
  { op: 'operator_not', cat: 'operators', shape: 'bool', ko: '%1 이 아니다', en: 'not %1', args: [{ k: 'bool', name: 'OPERAND' }] },
  { op: 'flipperoperator_isInBetween', cat: 'operators', shape: 'bool', ko: '%1 이 %2 와 %3 사이인가?', en: 'is %1 between %2 and %3 ?',
    args: [{ k: 'num', name: 'VALUE', def: '0' }, { k: 'num', name: 'LOW', def: '-10' }, { k: 'num', name: 'HIGH', def: '10' }] },
  { op: 'operator_join', cat: 'operators', shape: 'reporter', ko: '%1 와 %2 붙이기', en: 'join %1 %2', args: [{ k: 'text', name: 'STRING1', def: 'apple ' }, { k: 'text', name: 'STRING2', def: 'banana' }] },
  { op: 'operator_mod', cat: 'operators', shape: 'reporter', ko: '%1 ÷ %2 의 나머지', en: '%1 mod %2', args: [{ k: 'num', name: 'NUM1', def: '' }, { k: 'num', name: 'NUM2', def: '' }] },
  { op: 'operator_round', cat: 'operators', shape: 'reporter', ko: '%1 반올림', en: 'round %1', args: [{ k: 'num', name: 'NUM', def: '' }] },
  { op: 'operator_mathop', cat: 'operators', shape: 'reporter', ko: '%1 ( %2 )', en: '%1 of %2',
    args: [{ k: 'field', name: 'OPERATOR', opts: unit([['abs', '절댓값', 'abs'], ['floor', '내림', 'floor'], ['ceiling', '올림', 'ceiling'], ['sqrt', '제곱근', 'sqrt'], ['sin', 'sin', 'sin'], ['cos', 'cos', 'cos'], ['tan', 'tan', 'tan'], ['asin', 'asin', 'asin'], ['acos', 'acos', 'acos'], ['atan', 'atan', 'atan'], ['ln', 'ln', 'ln'], ['log', 'log', 'log'], ['e ^', 'e ^', 'e ^'], ['10 ^', '10 ^', '10 ^']]) },
      { k: 'num', name: 'NUM', def: '' }] },

  // ---- 변수 ----
  { op: 'data_setvariableto', cat: 'variables', shape: 'stack', ko: '%1 을 %2 로 정하기', en: 'set %1 to %2', args: [{ k: 'var', name: 'VARIABLE' }, { k: 'text', name: 'VALUE', def: '0' }] },
  { op: 'data_changevariableby', cat: 'variables', shape: 'stack', ko: '%1 을 %2 만큼 바꾸기', en: 'change %1 by %2', args: [{ k: 'var', name: 'VARIABLE' }, { k: 'num', name: 'VALUE', def: '1' }] },
  { op: 'data_variable', cat: 'variables', shape: 'reporter', ko: '%1', en: '%1', args: [{ k: 'var', name: 'VARIABLE' }] },
];

export const BY_OP = new Map(BLOCKS.map((b) => [b.op, b]));
export const MENU_BY_OP = new Map(MENUS.map((m) => [m.op, m]));

/** 분류 — 색은 스파이크 앱 느낌으로 우리가 고름 */
export const CATS: { id: Cat; ko: string; en: string; color: string; icon: string }[] = [
  { id: 'motor', ko: '모터', en: 'Motors', color: '#2B8CEE', icon: 'motor' },
  { id: 'move', ko: '움직이기', en: 'Movement', color: '#E9489A', icon: 'move' },
  { id: 'light', ko: '빛', en: 'Light', color: '#8E5CF6', icon: 'light' },
  { id: 'sound', ko: '소리', en: 'Sound', color: '#C150D8', icon: 'sound' },
  { id: 'events', ko: '이벤트', en: 'Events', color: '#F5B21B', icon: 'start' },
  { id: 'control', ko: '제어', en: 'Control', color: '#F08A24', icon: 'control' },
  { id: 'sensors', ko: '센서', en: 'Sensors', color: '#12B3D6', icon: 'distance' },
  { id: 'operators', ko: '연산', en: 'Operators', color: '#4CB85A', icon: 'operators' },
  { id: 'variables', ko: '변수', en: 'Variables', color: '#F57C1F', icon: 'variables' },
  { id: 'myblocks', ko: '내 블록', en: 'My Blocks', color: '#EF5A7A', icon: 'myblocks' },
];
export const CAT_COLOR = Object.fromEntries(CATS.map((c) => [c.id, c.color])) as Record<Cat, string>;

/** 스파이크 색 번호 (워드 블록 · 파이썬 color 모듈 같음) */
export const COLORS: { v: string; ko: string; en: string; hex: string }[] = [
  { v: '0', ko: '검정', en: 'black', hex: '#1f2937' },
  { v: '1', ko: '자홍', en: 'magenta', hex: '#e535a7' },
  { v: '2', ko: '보라', en: 'violet', hex: '#7c3aed' },
  { v: '3', ko: '파랑', en: 'blue', hex: '#2563eb' },
  { v: '4', ko: '하늘', en: 'azure', hex: '#38bdf8' },
  { v: '5', ko: '청록', en: 'turquoise', hex: '#14b8a6' },
  { v: '6', ko: '초록', en: 'green', hex: '#22c55e' },
  { v: '7', ko: '노랑', en: 'yellow', hex: '#facc15' },
  { v: '8', ko: '주황', en: 'orange', hex: '#f97316' },
  { v: '9', ko: '빨강', en: 'red', hex: '#ef4444' },
  { v: '10', ko: '흰색', en: 'white', hex: '#ffffff' },
  { v: '-1', ko: '색 없음', en: 'no color', hex: 'none' },
];
