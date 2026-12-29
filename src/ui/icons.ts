// 블록 그림(아이콘) — 스타랩이 직접 그린 단순한 선 그림. LEGO 아이콘 · 이미지를 옮기지 않았다(지시서: 블록 그림은 직접 새로 그린다).
// 모두 32×32 칸, 흰 선(stroke) 기준. 'f:' 로 시작하는 조각은 채움.

const G: Record<string, string[]> = {
  // ── 동작
  MediumMotor: ['M16 4a12 12 0 1 0 0.01 0', 'M16 10v12', 'M10 16h12'],
  Motor: ['M4 10h17a7 7 0 0 1 0 14H4z', 'M21 13a4 4 0 1 1 -0.01 0', 'M8 10v14'],
  Move: ['M5 8h6v16H5z', 'M21 8h6v16h-6z', 'M11 16h10', 'M16 4l-3 3h6z'],
  MoveTank: ['M4 6h8v20H4z', 'M20 6h8v20h-8z', 'M8 10v12', 'M24 10v12'],
  Display: ['M4 6h24v18H4z', 'M8 11h10', 'M8 15h14', 'M8 19h7', 'M12 28h8'],
  Sound: ['M5 12h5l7-6v20l-7-6H5z', 'M21 11a6 6 0 0 1 0 10', 'M24 7a11 11 0 0 1 0 18'],
  LED: ['M10 18a6 6 0 1 1 12 0v3H10z', 'M12 25h8', 'M16 4v3', 'M6 9l2 2', 'M26 9l-2 2'],
  // ── 흐름
  StartBlock: ['f:M9 5l17 11-17 11z'],
  Wait: ['M8 4h16', 'M8 28h16', 'M9 4c0 9 14 9 14 12s-14 3-14 12', 'M23 4c0 9-14 9-14 12s14 3 14 12'],
  LoopCondition: ['M7 16a9 9 0 0 1 16-6', 'M25 16a9 9 0 0 1-16 6', 'M23 4v6h-6', 'M9 28v-6h6'],
  LoopIndex: ['M10 6l-2 20', 'M20 6l-2 20', 'M6 12h18', 'M5 20h18'],
  CaseSelector: ['M4 16h9', 'M13 16l9-8h6', 'M13 16l9 8h6'],
  SwitchNonTabbed: ['M4 16h9', 'M13 16l9-8h6', 'M13 16l9 8h6'],
  Interrupt: ['M7 16a9 9 0 0 1 16-6', 'M23 4v6h-6', 'M17 19l8 8', 'M25 19l-8 8'],
  // ── 센서
  BrickButton: ['M6 4h20v24H6z', 'M13 13h6v6h-6z', 'M16 8v2', 'M16 22v2', 'M10 16h1', 'M21 16h1'],
  ColorSensor: ['M6 8h20v16H6z', 'M16 11a5 5 0 1 0 0.01 0', 'f:M16 14a2 2 0 1 0 0.01 0'],
  Gyro: ['M16 5a11 11 0 1 0 11 11', 'M27 16l-3-4', 'M27 16l3-4', 'M16 16l6-6'],
  InfraredSensor: ['M4 9h24v14H4z', 'M11 13a3 3 0 1 0 0.01 0', 'M21 13a3 3 0 1 0 0.01 0'],
  RotationSensor: ['M16 5a11 11 0 1 0 0.01 0', 'M16 16V5', 'M16 16l8 5'],
  TemperatureSensor: ['M13 5a3 3 0 0 1 6 0v13a6 6 0 1 1-6 0z', 'f:M16 20a3 3 0 1 0 0.01 0'],
  Timer: ['M16 8a10 10 0 1 0 0.01 0', 'M13 4h6', 'M16 18v-6', 'M16 18l4 3'],
  TouchSensor: ['M6 10h20v14H6z', 'M12 4h8v6h-8z', 'M16 14v6', 'M13 17h6'],
  UltrasonicSensor: ['M4 8h24v16H4z', 'M11 12a4 4 0 1 0 0.01 0', 'M21 12a4 4 0 1 0 0.01 0'],
  EnergyMeter: ['M6 9h18v14H6z', 'M24 13h3v6h-3', 'M16 11l-4 6h5l-3 5'],
  SoundSensor: ['M12 5a4 4 0 0 1 8 0v10a4 4 0 0 1-8 0z', 'M8 14a8 8 0 0 0 16 0', 'M16 22v6', 'M11 28h10'],
  HWPageManualInput: ['M6 6h20v20H6z', 'M11 16h10'],
  HWPageManualOutput: ['M6 6h20v20H6z', 'M11 16h10'],
  // ── 데이터
  Variable: ['M5 10h22v15H5z', 'M12 10V6h8v4', 'M5 16h22'],
  Constant: ['M7 14h18v13H7z', 'M11 14v-4a5 5 0 0 1 10 0v4'],
  ArrayOperations: ['M10 5H6v22h4', 'M22 5h4v22h-4', 'M12 12h8', 'M12 16h8', 'M12 20h8'],
  BooleanOperations: ['M6 7h8a9 9 0 0 1 0 18H6z', 'M23 16h5', 'M2 11h4', 'M2 21h4'],
  Math: ['M9 5v8', 'M5 9h8', 'M19 9h8', 'M6 20l6 6', 'M12 20l-6 6', 'M19 22h8', 'f:M23 19a1.3 1.3 0 1 0 0.01 0', 'f:M23 25a1.3 1.3 0 1 0 0.01 0'],
  Round: ['M6 12c3-3 5 3 8 0s5-3 8 0', 'M6 20c3-3 5 3 8 0s5-3 8 0', 'M25 8l3 0'],
  Compare: ['M12 9l-7 7 7 7', 'M20 9l7 7-7 7', 'M14 14h4', 'M14 18h4'],
  Range: ['M5 8v16', 'M27 8v16', 'M5 16h22', 'f:M16 13a3 3 0 1 0 0.01 0'],
  Text: ['M6 25l6-18 6 18', 'M8 19h8', 'M22 15a4 4 0 1 1 0 8a4 4 0 0 1 0-8z', 'M26 14v11'],
  Random: ['M6 6h20v20H6z', 'f:M11 10a1.6 1.6 0 1 0 0.01 0', 'f:M21 22a1.6 1.6 0 1 0 0.01 0', 'f:M16 16a1.6 1.6 0 1 0 0.01 0'],
  // ── 고급
  FileAccess: ['M8 4h11l6 6v18H8z', 'M19 4v6h6', 'M12 16h9', 'M12 20h9'],
  Datalogging: ['M5 5v22h22', 'M8 22l6-8 5 4 7-10'],
  Messaging: ['M4 8h24v16H4z', 'M4 8l12 9 12-9'],
  Bluetooth: ['M16 28V12', 'M10 8a9 9 0 0 1 12 0', 'M7 5a13 13 0 0 1 18 0', 'f:M16 11a2 2 0 1 0 0.01 0'],
  KeepAlive: ['M20 6a10 10 0 1 0 6 15a8 8 0 0 1-6-15z', 'M6 27L26 7'],
  RawSensorValue: ['M4 16c3-9 5-9 8 0s5 9 8 0 5-9 8 0'],
  UnregulatedMotor: ['M4 10h17a7 7 0 0 1 0 14H4z', 'M10 17c2-3 3 3 5 0'],
  InvertMotor: ['M5 11h18', 'M19 7l4 4-4 4', 'M27 21H9', 'M13 17l-4 4 4 4'],
  StopBlock: ['f:M8 8h16v16H8z'],
  CommentBlock: ['M5 6h22v15H13l-6 6v-6H5z'],
  // ── 카메라
  Pixy2Camera: ['M4 10h24v15H4z', 'M9 10V7h6v3', 'M16 13a4.5 4.5 0 1 0 0.01 0', 'f:M16 15.5a2 2 0 1 0 0.01 0', 'f:M24 13a1.2 1.2 0 1 0 0.01 0'],
  OpenMVCamera: ['M7 5h18v22H7z', 'M16 9a5 5 0 1 0 0.01 0', 'f:M16 12a2 2 0 1 0 0.01 0', 'M11 22h10', 'M11 25h6'],
  ColorSensorRGB: ['M6 8h20v16H6z', 'M13 12.5a3.4 3.4 0 1 0 0.01 0', 'M19 12.5a3.4 3.4 0 1 0 0.01 0', 'M16 15.5a3.4 3.4 0 1 0 0.01 0'],
  // ── 그 밖
  Addon: ['M6 12h5a3 3 0 1 1 6 0h5v5a3 3 0 1 1 0 6v4H6z'],
  MyBlock: ['M6 10h7a3 3 0 1 1 6 0h7v16H6z'],
  Unknown: ['M12 11a4 4 0 1 1 6 3c-2 1-2 2-2 4', 'f:M16 23a1.5 1.5 0 1 0 0.01 0'],
};

export function hasIcon(group: string): boolean {
  return group in G;
}

/** SVG 조각(문자열 path 들) — 크기 size, 왼쪽 위 (x, y) */
export function iconPaths(group: string): { d: string; fill: boolean }[] {
  return (G[group] ?? G.Unknown).map((p) => (p.startsWith('f:') ? { d: p.slice(2), fill: true } : { d: p, fill: false }));
}

/** HTML 안에 넣는 작은 SVG 글 */
export function iconSvg(group: string, color = '#fff', size = 28): string {
  const ps = iconPaths(group)
    .map((p) => (p.fill ? `<path d="${p.d}" fill="${color}"/>` : `<path d="${p.d}" fill="none" stroke="${color}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>`))
    .join('');
  return `<svg viewBox="0 0 32 32" width="${size}" height="${size}" aria-hidden="true">${ps}</svg>`;
}
