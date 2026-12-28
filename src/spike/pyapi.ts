// 스파이크 앱 3 파이썬 API — 점(.)을 찍으면 보이는 목록 (LEGO 공식 문서의 모듈 · 함수 · 상수)
import type { Completion, CompletionContext, CompletionResult } from '@codemirror/autocomplete';
import { L } from '../i18n';

type Item = [name: string, sig: string, ko: string, en: string];
const F = (name: string, sig: string, ko: string, en: string): Item => [name, sig, ko, en];
const C = (names: string, ko: string, en: string): Item[] => names.split(' ').map((n) => [n, '', ko, en]);

const IMAGES = 'HEART HEART_SMALL HAPPY SMILE SAD CONFUSED ANGRY ASLEEP SURPRISED SILLY FABULOUS MEH YES NO CLOCK12 CLOCK1 CLOCK2 CLOCK3 CLOCK4 CLOCK5 CLOCK6 CLOCK7 CLOCK8 CLOCK9 CLOCK10 CLOCK11 ARROW_N ARROW_NE ARROW_E ARROW_SE ARROW_S ARROW_SW ARROW_W ARROW_NW GO_RIGHT GO_LEFT GO_UP GO_DOWN TRIANGLE TRIANGLE_LEFT CHESSBOARD DIAMOND DIAMOND_SMALL SQUARE SQUARE_SMALL RABBIT COW MUSIC_CROTCHET MUSIC_QUAVER MUSIC_QUAVERS PITCHFORK XMAS PACMAN TARGET TSHIRT ROLLERSKATE DUCK HOUSE TORTOISE BUTTERFLY STICKFIGURE GHOST SWORD GIRAFFE SKULL UMBRELLA SNAKE'
  .split(' ').map((n) => `IMAGE_${n}`).join(' ');

export const API: Record<string, Item[]> = {
  runloop: [
    F('run', '(*functions)', '여러 async 함수를 함께 돌림 — 프로그램의 시작', 'Run one or more async functions together — the program entry'),
    F('sleep_ms', '(duration)', '밀리초만큼 기다림 (await 와 함께)', 'Wait for milliseconds (use with await)'),
    F('until', '(function, timeout=0)', 'function() 이 참이 될 때까지 기다림 (await)', 'Wait until function() returns True (await)'),
  ],
  cobricks: [
    F('send', '(text)', '상대 허브에 글자 보내기 (await) — 보냈으면 True. 계속 보내는 동안은 연결을 이어 두고 3초 안 보내면 끊어요. 받은 뒤 5초가 지나야 보내요', 'Send text to the other hub (await) — True if sent. Keeps the link while you keep sending; drops it after 3 s idle. Waits 5 s after receiving'),
    F('keep_link', '(on=True)', 'keep_link() = 프로그램이 끝날 때까지 연결 유지(보내기만 하는 허브) · keep_link(5) = 마지막으로 보낸 뒤 5초 지나면 끊음 · keep_link(False) = 처음대로 3초', 'keep_link() = keep the link until the program ends (sender-only hub) · keep_link(5) = drop 5 s after the last send · keep_link(False) = default 3 s'),
    F('hang_up', '()', '연결을 바로 끊기 — 상대가 곧 이쪽으로 보내야 할 때', 'Drop the link now — when the other hub needs to send back soon'),
    F('receive', '()', '메시지가 올 때까지 기다렸다가 받음 (await) — 늘 글자', 'Wait for a message (await) — always text'),
    F('check', '()', '기다리지 않고 온 메시지 보기 (없으면 None)', 'Look for a message without waiting (None if none)'),
    F('set_peer', '(address)', "상대 허브 주소 정하기, 예: set_peer('E0:FF:F1:62:92:4F')", "Set the other hub's address"),
    F('my_address', '()', '이 허브의 블루투스 주소', "This hub's Bluetooth address"),
    F('peer', '()', "지금 상대 주소 (모르면 '')", "Current peer address ('' if unknown)"),
  ],
  hub: [
    ...C('light_matrix light button sound motion_sensor port', '허브 안의 모듈', 'Module inside the hub'),
    F('device_uuid', '()', '허브 고유 번호', 'The hub UUID'),
    F('hardware_id', '()', '하드웨어 번호', 'Hardware id'),
    F('temperature', '()', '허브 온도 (0.1 °C 단위)', 'Hub temperature (decidegrees C)'),
    F('power_off', '()', '허브 끄기', 'Turn the hub off'),
  ],
  light_matrix: [
    F('write', '(text, intensity=100, time_per_character=500)', '글자를 흘려 보여 줌 (await 가능)', 'Scroll text (awaitable)'),
    F('show_image', '(image)', '정해진 그림 (IMAGE_…)', 'Show a built-in image (IMAGE_…)'),
    F('show', '(pixels)', '밝기 25개(0~100) 목록으로 그림', 'Show a list of 25 brightness values (0–100)'),
    F('set_pixel', '(x, y, intensity)', '점 하나 밝기 (0~4, 0~4, 0~100)', 'Set one pixel (0–4, 0–4, 0–100)'),
    F('get_pixel', '(x, y)', '점 하나 밝기', 'Brightness of one pixel'),
    F('clear', '()', '모두 끄기', 'Turn all pixels off'),
    F('set_orientation', '(top)', '화면 방향 (ORIENTATION_…)', 'Display orientation (ORIENTATION_…)'),
    F('get_orientation', '()', '지금 화면 방향', 'Current orientation'),
    ...C('ORIENTATION_UP ORIENTATION_LEFT ORIENTATION_RIGHT ORIENTATION_DOWN', '화면 방향', 'Orientation'),
    ...C(IMAGES, '그림 (show_image 에)', 'Image (for show_image)'),
  ],
  light: [
    F('color', '(light, color)', '불 색 (light.POWER · light.CONNECT, color.…)', 'Set a light color (light.POWER / CONNECT, color.…)'),
    ...C('POWER CONNECT', '허브 불', 'Hub light'),
  ],
  button: [
    F('pressed', '(button)', '눌린 시간 ms (안 눌림 0) — button.LEFT · RIGHT', 'Milliseconds pressed (0 = not) — button.LEFT / RIGHT'),
    ...C('LEFT RIGHT', '허브 단추', 'Hub button'),
  ],
  sound: [
    F('beep', '(freq=440, duration=500, volume=100)', '삐 소리 (await 가능)', 'Beep (awaitable)'),
    F('stop', '()', '소리 멈춤', 'Stop sound'),
    F('volume', '(volume)', '소리 크기 0~100', 'Volume 0–100'),
    ...C('ANY DEFAULT WAVEFORM_SINE WAVEFORM_SQUARE WAVEFORM_SAWTOOTH WAVEFORM_TRIANGLE', '소리 상수', 'Sound constant'),
  ],
  motion_sensor: [
    F('tilt_angles', '()', '(요, 피치, 롤) — 0.1° 단위', '(yaw, pitch, roll) in decidegrees'),
    F('reset_yaw', '(angle)', '요 각도를 정함 (보통 0)', 'Set the yaw angle (usually 0)'),
    F('up_face', '()', '위를 보는 면 (TOP · FRONT …)', 'Face pointing up (TOP, FRONT …)'),
    F('gesture', '()', '마지막 몸짓 (TAPPED · SHAKEN …)', 'Last gesture (TAPPED, SHAKEN …)'),
    F('acceleration', '(raw_unfiltered=False)', '가속도 (x, y, z)', 'Acceleration (x, y, z)'),
    F('angular_velocity', '(raw_unfiltered=False)', '회전 속도 (x, y, z)', 'Angular velocity (x, y, z)'),
    F('stable', '()', '가만히 있으면 True', 'True when still'),
    F('tap_count', '()', '톡 친 횟수', 'Tap count'),
    F('reset_tap_count', '()', '톡 친 횟수 0', 'Reset tap count'),
    F('quaternion', '()', '쿼터니언 (w, x, y, z)', 'Quaternion (w, x, y, z)'),
    F('set_yaw_face', '(up)', '요를 잴 면', 'Face used for yaw'),
    F('get_yaw_face', '()', '요를 재는 면', 'Face used for yaw'),
    ...C('TAPPED DOUBLE_TAPPED SHAKEN FALLING UNKNOWN', '몸짓', 'Gesture'),
    ...C('TOP FRONT RIGHT BOTTOM BACK LEFT', '허브 면', 'Hub face'),
  ],
  port: C('A B C D E F', '허브 포트', 'Hub port'),
  motor: [
    F('run', '(port, velocity, *, acceleration=1000)', '계속 돌림 (°/s)', 'Run continuously (deg/s)'),
    F('run_for_degrees', '(port, degrees, velocity, *, stop=BRAKE, acceleration, deceleration)', '정한 각도만큼 (await)', 'Run for degrees (await)'),
    F('run_for_time', '(port, duration, velocity, *, stop=BRAKE, acceleration, deceleration)', '정한 시간(ms)만큼 (await)', 'Run for ms (await)'),
    F('run_to_absolute_position', '(port, position, velocity, *, direction=SHORTEST_PATH, stop, acceleration, deceleration)', '절대 위치 0~359 로 (await)', 'Go to absolute position 0–359 (await)'),
    F('run_to_relative_position', '(port, position, velocity, *, stop, acceleration, deceleration)', '상대 위치로 (await)', 'Go to relative position (await)'),
    F('stop', '(port, *, stop=BRAKE)', '멈춤', 'Stop'),
    F('absolute_position', '(port)', '절대 위치 −180~179', 'Absolute position −180–179'),
    F('relative_position', '(port)', '상대 위치', 'Relative position'),
    F('reset_relative_position', '(port, position)', '상대 위치를 정함', 'Set the relative position'),
    F('velocity', '(port)', '지금 속도 °/s', 'Current velocity deg/s'),
    F('set_duty_cycle', '(port, pwm)', '힘 −10000~10000', 'Power −10000–10000'),
    F('get_duty_cycle', '(port)', '지금 힘', 'Current power'),
    ...C('COAST BRAKE HOLD CONTINUE SMART_COAST SMART_BRAKE', '멈추는 방법 (stop=)', 'Stop mode (stop=)'),
    ...C('CLOCKWISE COUNTERCLOCKWISE SHORTEST_PATH LONGEST_PATH', '방향 (direction=)', 'Direction (direction=)'),
    ...C('READY RUNNING STALLED CANCELLED ERROR DISCONNECTED', '움직임 결과', 'Movement result'),
  ],
  motor_pair: [
    F('pair', '(pair, left_motor, right_motor)', '모터 두 개를 짝으로 (PAIR_1, port.A, port.B)', 'Pair two motors (PAIR_1, port.A, port.B)'),
    F('unpair', '(pair)', '짝 풀기', 'Unpair'),
    F('move', '(pair, steering, *, velocity=360, acceleration=1000)', '운전대 −100~100 으로 계속 움직임', 'Move with steering −100–100'),
    F('move_for_degrees', '(pair, degrees, steering, *, velocity, stop, acceleration, deceleration)', '정한 각도만큼 (await)', 'Move for degrees (await)'),
    F('move_for_time', '(pair, duration, steering, *, velocity, stop, acceleration, deceleration)', '정한 시간(ms)만큼 (await)', 'Move for ms (await)'),
    F('move_tank', '(pair, left_velocity, right_velocity, *, acceleration)', '왼쪽 · 오른쪽 속도로 계속', 'Tank move'),
    F('move_tank_for_degrees', '(pair, degrees, left_velocity, right_velocity, *, stop, acceleration, deceleration)', '탱크 — 각도만큼 (await)', 'Tank for degrees (await)'),
    F('move_tank_for_time', '(pair, duration, left_velocity, right_velocity, *, stop, acceleration, deceleration)', '탱크 — 시간만큼 (await)', 'Tank for ms (await)'),
    F('stop', '(pair, *, stop=BRAKE)', '멈춤', 'Stop'),
    ...C('PAIR_1 PAIR_2 PAIR_3', '모터 짝', 'Motor pair'),
  ],
  color_sensor: [
    F('color', '(port)', '색 번호 (color.RED …, 없음 −1)', 'Color id (color.RED …, none −1)'),
    F('reflection', '(port)', '반사광 0~100', 'Reflected light 0–100'),
    F('rgbi', '(port)', '(빨강, 초록, 파랑, 밝기) 0~1024', '(red, green, blue, intensity) 0–1024'),
  ],
  color: C('BLACK MAGENTA PURPLE BLUE AZURE TURQUOISE GREEN YELLOW ORANGE RED WHITE UNKNOWN', '색', 'Color'),
  distance_sensor: [
    F('distance', '(port)', '거리 mm (못 재면 −1)', 'Distance in mm (−1 = none)'),
    F('show', '(port, pixels)', '눈 불 4개 밝기 [0~100 ×4]', 'Light up the 4 eye lights [0–100 ×4]'),
    F('set_pixel', '(port, x, y, intensity)', '눈 불 하나', 'One eye light'),
    F('get_pixel', '(port, x, y)', '눈 불 하나 밝기', 'Brightness of one eye light'),
    F('clear', '(port)', '눈 불 끄기', 'Turn eye lights off'),
  ],
  force_sensor: [
    F('force', '(port)', '누른 힘 0~100 (0.1 N)', 'Force 0–100 (decinewtons)'),
    F('pressed', '(port)', '눌렸으면 True', 'True when pressed'),
    F('raw', '(port)', '센서 원래 값', 'Raw value'),
  ],
  color_matrix: [
    F('show', '(port, pixels)', '3×3 색 점 9개', 'Show 9 color pixels'),
    F('set_pixel', '(port, x, y, pixel)', '점 하나 (색, 밝기)', 'One pixel (color, intensity)'),
    F('get_pixel', '(port, x, y)', '점 하나', 'One pixel'),
    F('clear', '(port)', '끄기', 'Turn off'),
  ],
  device: [
    F('id', '(port)', '꽂힌 장치 종류 번호', 'Device type id on the port'),
    F('data', '(port)', '장치 원래 값 목록', 'Raw device data'),
    F('ready', '(port)', '준비됐으면 True', 'True when ready'),
    F('set_duty_cycle', '(port, duty_cycle)', '힘', 'Power'),
    F('get_duty_cycle', '(port)', '지금 힘', 'Current power'),
  ],
};

const MODULES = ['cobricks', 'runloop', 'hub', 'motor', 'motor_pair', 'color_sensor', 'color', 'distance_sensor', 'force_sensor', 'color_matrix', 'device', 'light_matrix', 'light', 'button', 'sound', 'motion_sensor', 'port'];
const IMPORTABLE = ['cobricks', 'hub', 'runloop', 'motor', 'motor_pair', 'color_sensor', 'color', 'distance_sensor', 'force_sensor', 'color_matrix', 'device'];

function opt([name, sig, ko, en]: Item): Completion {
  const fn = !!sig;
  return {
    label: name,
    type: fn ? 'function' : /^[A-Z0-9_]+$/.test(name) ? 'constant' : 'namespace',
    detail: sig,
    info: L(ko, en),
    apply: fn ? `${name}()` : name,
    boost: fn ? 1 : 0,
  };
}

/** CodeMirror 자동 완성 */
export function spikeComplete(ctx: CompletionContext): CompletionResult | null {
  const line = ctx.state.doc.lineAt(ctx.pos);
  const before = line.text.slice(0, ctx.pos - line.from);
  // 글 · 주석 안에서는 안 함
  if (/#/.test(before.replace(/(['"]).*?\1/g, ''))) return null;
  const dot = /([A-Za-z_][\w]*)\.(\w*)$/.exec(before);
  if (dot) {
    const list = API[dot[1] === 'codebrix' ? 'cobricks' : dot[1]];
    if (!list) return null;
    return { from: ctx.pos - dot[2].length, options: list.map(opt), validFor: /^\w*$/ };
  }
  const imp = /^\s*from\s+(hub|cobricks|codebrix)\s+import\s+(?:[\w\s,]*,\s*)?(\w*)$/.exec(before);
  if (imp) return { from: ctx.pos - imp[2].length, options: API[imp[1] === 'codebrix' ? 'cobricks' : imp[1]].map(opt), validFor: /^\w*$/ };
  const imp2 = /^\s*(?:import|from)\s+(?:[\w\s,]*,\s*)?(\w*)$/.exec(before);
  if (imp2) return { from: ctx.pos - imp2[1].length, options: IMPORTABLE.map((m) => ({ label: m, type: 'namespace' })), validFor: /^\w*$/ };
  const word = ctx.matchBefore(/\w+/);
  if (!word || (word.from === word.to && !ctx.explicit) || word.to - word.from < 2) return null;
  return { from: word.from, options: MODULES.map((m) => ({ label: m, type: 'namespace', info: L('스파이크 모듈', 'SPIKE module') })), validFor: /^\w*$/ };
}
