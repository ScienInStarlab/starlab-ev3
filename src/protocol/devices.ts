// 장치 종류 · 모드 이름(우리 말) · 값 표시
import { TYPE } from './brick';
import { L } from '../i18n';

export interface ModeDef {
  mode: number;
  label: string;
  unit: string;
}

export interface DeviceDef {
  name: string;
  modes: ModeDef[];
}

const COLOR_NAMES = [L('없음', 'None'), L('검정', 'Black'), L('파랑', 'Blue'), L('초록', 'Green'), L('노랑', 'Yellow'), L('빨강', 'Red'), L('흰색', 'White'), L('갈색', 'Brown')];
export const COLOR_CSS = ['#d1d5db', '#111827', '#2563eb', '#16a34a', '#facc15', '#dc2626', '#ffffff', '#92400e'];

const MOTOR_MODES: ModeDef[] = [{ mode: 0, label: L('회전 각도', 'Rotation Angle'), unit: '°' }, { mode: 1, label: L('회전 수', 'Rotations'), unit: L('바퀴', 'rot') }, { mode: 2, label: L('현재 파워', 'Current Power'), unit: '%' }];

export const DEVICES: Record<number, DeviceDef> = {
  [TYPE.NXT_TOUCH]: { name: L('NXT 터치 센서', 'NXT Touch Sensor'), modes: [{ mode: 0, label: L('눌림 상태', 'Pressed State'), unit: '' }, { mode: 1, label: L('누른 횟수', 'Press Count'), unit: L('번', 'presses') }] },
  [TYPE.TOUCH]: { name: L('터치 센서', 'Touch Sensor'), modes: [{ mode: 0, label: L('눌림 상태', 'Pressed State'), unit: '' }, { mode: 1, label: L('누른 횟수', 'Press Count'), unit: L('번', 'presses') }] },
  [TYPE.COLOR]: {
    name: L('컬러 센서', 'Color Sensor'),
    modes: [{ mode: 0, label: L('반사광', 'Reflected Light'), unit: '%' }, { mode: 1, label: L('주변광', 'Ambient Light'), unit: '%' }, { mode: 2, label: L('색', 'Color'), unit: '' }],
  },
  [TYPE.ULTRASONIC]: {
    name: L('초음파 센서', 'Ultrasonic Sensor'),
    modes: [{ mode: 0, label: L('거리', 'Distance'), unit: 'cm' }, { mode: 1, label: L('거리', 'Distance'), unit: 'inch' }, { mode: 2, label: L('다른 초음파 감지', 'Other Ultrasound Detected'), unit: '' }],
  },
  [TYPE.GYRO]: { name: L('자이로 센서', 'Gyro Sensor'), modes: [{ mode: 0, label: L('각도', 'Angle'), unit: '°' }, { mode: 1, label: L('각속도', 'Turn Rate'), unit: '°/s' }] },
  [TYPE.IR]: {
    name: L('적외선 센서', 'Infrared Sensor'),
    modes: [{ mode: 0, label: L('가까움', 'Proximity'), unit: '%' }, { mode: 1, label: L('비컨', 'Beacon'), unit: '' }, { mode: 2, label: L('리모컨 단추', 'Remote Buttons'), unit: '' }],
  },
  [TYPE.LARGE_MOTOR]: { name: L('라지 모터', 'Large Motor'), modes: MOTOR_MODES },
  [TYPE.MEDIUM_MOTOR]: { name: L('미디엄 모터', 'Medium Motor'), modes: MOTOR_MODES },
  // NXT · 에너지 미터 — 모드 번호는 펌웨어 typedata.rcf
  [TYPE.NXT_LIGHT]: { name: L('NXT 빛 센서', 'NXT Light Sensor'), modes: [{ mode: 0, label: L('반사광', 'Reflected Light'), unit: '%' }, { mode: 1, label: L('주변광', 'Ambient Light'), unit: '%' }] },
  [TYPE.NXT_SOUND]: { name: L('NXT 소리 센서', 'NXT Sound Sensor'), modes: [{ mode: 0, label: L('소리 dB', 'Sound dB'), unit: '%' }, { mode: 1, label: L('소리 dBA', 'Sound dBA'), unit: '%' }] },
  [TYPE.NXT_COLOR]: { name: L('NXT 컬러 센서', 'NXT Color Sensor'), modes: [{ mode: 0, label: L('반사광', 'Reflected Light'), unit: '%' }, { mode: 1, label: L('주변광', 'Ambient Light'), unit: '%' }, { mode: 2, label: L('색', 'Color'), unit: '' }] },
  [TYPE.NXT_ULTRASONIC]: { name: L('NXT 초음파 센서', 'NXT Ultrasonic Sensor'), modes: [{ mode: 0, label: L('거리', 'Distance'), unit: 'cm' }, { mode: 1, label: L('거리', 'Distance'), unit: 'inch' }] },
  [TYPE.NXT_TEMP]: { name: L('NXT 온도 센서', 'NXT Temperature Sensor'), modes: [{ mode: 0, label: L('온도', 'Temperature'), unit: '°C' }, { mode: 1, label: L('온도', 'Temperature'), unit: '°F' }] },
  [TYPE.ENERGY]: {
    name: L('에너지 미터', 'Energy Meter'),
    modes: [
      { mode: 0, label: L('들어오는 전압', 'Voltage In'), unit: 'V' }, { mode: 1, label: L('들어오는 전류', 'Current In'), unit: 'A' }, { mode: 2, label: L('나가는 전압', 'Voltage Out'), unit: 'V' },
      { mode: 3, label: L('나가는 전류', 'Current Out'), unit: 'A' }, { mode: 4, label: L('저장된 에너지', 'Stored Energy'), unit: 'J' }, { mode: 5, label: L('들어오는 전력', 'Power In'), unit: 'W' }, { mode: 6, label: L('나가는 전력', 'Power Out'), unit: 'W' },
    ],
  },
};

export function deviceName(type: number): string {
  if (type === TYPE.NONE || type === 0) return L('연결 안 됨', 'Not connected');
  if (type === TYPE.ERROR) return L('잘못 꽂힘', 'Bad connection');
  if (type === TYPE.UNKNOWN) return L('알아보는 중', 'Detecting…');
  return DEVICES[type]?.name ?? L(`알 수 없는 장치 (${type})`, `Unknown device (${type})`);
}

export function isMotor(type: number): boolean {
  return type === TYPE.LARGE_MOTOR || type === TYPE.MEDIUM_MOTOR;
}

export function modeOf(type: number, mode: number): ModeDef | undefined {
  return DEVICES[type]?.modes.find((m) => m.mode === mode);
}

/** 화면 값 — 숫자 · 단위 · (색 모드면) 색 */
export function showValue(type: number, mode: number, v: number | null): { text: string; unit: string; color?: string } {
  if (v === null) return { text: '—', unit: '' };
  const md = modeOf(type, mode);
  if ((type === TYPE.COLOR || type === TYPE.NXT_COLOR) && mode === 2) {
    const i = Math.round(v);
    return { text: COLOR_NAMES[i] ?? String(i), unit: '', color: COLOR_CSS[i] };
  }
  if ((type === TYPE.TOUCH || type === TYPE.NXT_TOUCH) && mode === 0) return { text: v >= 0.5 ? L('눌림', 'Pressed') : L('안 눌림', 'Released'), unit: '' };
  const r = Math.abs(v) >= 100 || Number.isInteger(v) ? Math.round(v) : Math.round(v * 10) / 10;
  return { text: String(r), unit: md?.unit ?? '' };
}
