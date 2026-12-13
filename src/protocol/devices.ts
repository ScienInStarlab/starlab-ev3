// 장치 종류 · 모드 이름(우리 말) · 값 표시
import { TYPE } from './brick';

export interface ModeDef {
  mode: number;
  label: string;
  unit: string;
}

export interface DeviceDef {
  name: string;
  modes: ModeDef[];
}

const COLOR_NAMES = ['없음', '검정', '파랑', '초록', '노랑', '빨강', '흰색', '갈색'];
export const COLOR_CSS = ['#d1d5db', '#111827', '#2563eb', '#16a34a', '#facc15', '#dc2626', '#ffffff', '#92400e'];

const MOTOR_MODES: ModeDef[] = [{ mode: 0, label: '회전 각도', unit: '°' }, { mode: 1, label: '회전 수', unit: '바퀴' }, { mode: 2, label: '현재 파워', unit: '%' }];

export const DEVICES: Record<number, DeviceDef> = {
  [TYPE.NXT_TOUCH]: { name: 'NXT 터치 센서', modes: [{ mode: 0, label: '눌림 상태', unit: '' }, { mode: 1, label: '누른 횟수', unit: '번' }] },
  [TYPE.TOUCH]: { name: '터치 센서', modes: [{ mode: 0, label: '눌림 상태', unit: '' }, { mode: 1, label: '누른 횟수', unit: '번' }] },
  [TYPE.COLOR]: {
    name: '컬러 센서',
    modes: [{ mode: 0, label: '반사광', unit: '%' }, { mode: 1, label: '주변광', unit: '%' }, { mode: 2, label: '색', unit: '' }],
  },
  [TYPE.ULTRASONIC]: {
    name: '초음파 센서',
    modes: [{ mode: 0, label: '거리', unit: 'cm' }, { mode: 1, label: '거리', unit: 'inch' }, { mode: 2, label: '다른 초음파 감지', unit: '' }],
  },
  [TYPE.GYRO]: { name: '자이로 센서', modes: [{ mode: 0, label: '각도', unit: '°' }, { mode: 1, label: '각속도', unit: '°/s' }] },
  [TYPE.IR]: {
    name: '적외선 센서',
    modes: [{ mode: 0, label: '가까움', unit: '%' }, { mode: 1, label: '비컨', unit: '' }, { mode: 2, label: '리모컨 단추', unit: '' }],
  },
  [TYPE.LARGE_MOTOR]: { name: '라지 모터', modes: MOTOR_MODES },
  [TYPE.MEDIUM_MOTOR]: { name: '미디엄 모터', modes: MOTOR_MODES },
  // NXT · 에너지 미터 — 모드 번호는 펌웨어 typedata.rcf
  [TYPE.NXT_LIGHT]: { name: 'NXT 빛 센서', modes: [{ mode: 0, label: '반사광', unit: '%' }, { mode: 1, label: '주변광', unit: '%' }] },
  [TYPE.NXT_SOUND]: { name: 'NXT 소리 센서', modes: [{ mode: 0, label: '소리 dB', unit: '%' }, { mode: 1, label: '소리 dBA', unit: '%' }] },
  [TYPE.NXT_COLOR]: { name: 'NXT 컬러 센서', modes: [{ mode: 0, label: '반사광', unit: '%' }, { mode: 1, label: '주변광', unit: '%' }, { mode: 2, label: '색', unit: '' }] },
  [TYPE.NXT_ULTRASONIC]: { name: 'NXT 초음파 센서', modes: [{ mode: 0, label: '거리', unit: 'cm' }, { mode: 1, label: '거리', unit: 'inch' }] },
  [TYPE.NXT_TEMP]: { name: 'NXT 온도 센서', modes: [{ mode: 0, label: '온도', unit: '°C' }, { mode: 1, label: '온도', unit: '°F' }] },
  [TYPE.ENERGY]: {
    name: '에너지 미터',
    modes: [
      { mode: 0, label: '들어오는 전압', unit: 'V' }, { mode: 1, label: '들어오는 전류', unit: 'A' }, { mode: 2, label: '나가는 전압', unit: 'V' },
      { mode: 3, label: '나가는 전류', unit: 'A' }, { mode: 4, label: '저장된 에너지', unit: 'J' }, { mode: 5, label: '들어오는 전력', unit: 'W' }, { mode: 6, label: '나가는 전력', unit: 'W' },
    ],
  },
};

export function deviceName(type: number): string {
  if (type === TYPE.NONE || type === 0) return '연결 안 됨';
  if (type === TYPE.ERROR) return '잘못 꽂힘';
  if (type === TYPE.UNKNOWN) return '알아보는 중';
  return DEVICES[type]?.name ?? `알 수 없는 장치 (${type})`;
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
  if ((type === TYPE.TOUCH || type === TYPE.NXT_TOUCH) && mode === 0) return { text: v >= 0.5 ? '눌림' : '안 눌림', unit: '' };
  const r = Math.abs(v) >= 100 || Number.isInteger(v) ? Math.round(v) : Math.round(v * 10) / 10;
  return { text: String(r), unit: md?.unit ?? '' };
}
