// 파일 열기 — 파이썬 파일이 스파이크용인지 EV3 용인지
/** 스파이크 앱 3 파이썬인지 — EV3(pybricks · ev3dev) 표시가 없고 스파이크 모듈을 부르면 */
export function isSpikePython(src: string): boolean {
  if (/^\s*(from|import)\s+(pybricks|ev3dev)/m.test(src)) return false;
  return /^\s*from\s+hub\s+import\b/m.test(src) || /^\s*import\s+.*\b(runloop|motor_pair|color_sensor|distance_sensor|force_sensor|color_matrix)\b/m.test(src);
}
