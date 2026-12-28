// 워드 블록(sb3 blocks) → 허브 파이썬 (스파이크 앱 3 공식 펌웨어의 파이썬 그대로 — 펌웨어 바꾸지 않음)
// 시작 블록마다 async 함수 하나, runloop.run(...) 으로 함께 돌림 (스크래치처럼 동시에).
import { steerNum, type SBlock, type SBlocks } from './sb3';

type In = [number, unknown, unknown?];

const MOTOR_MAX = '{48: 1110, 49: 1050, 65: 660, 75: 1110, 76: 1050}';

const HEAD = `from hub import light_matrix, light, button, sound, port, motion_sensor
import motor, motor_pair, color_sensor, distance_sensor, force_sensor, runloop, color, random, math, time

# 워드 블록에서 만든 코드 (CoBricks)
_spd = {}
_stop = {}
_vol = [100]
_mv = {'spd': 50, 'cm': 17.5, 'pair': None}
_msg = {}
_t0 = [time.ticks_ms()]
_bri = [100]

def _timer():
    return time.ticks_diff(time.ticks_ms(), _t0[0]) / 1000

def _face(f):
    m = {'front': motion_sensor.FRONT, 'back': motion_sensor.BACK, 'up': motion_sensor.TOP,
         'down': motion_sensor.BOTTOM, 'rightside': motion_sensor.RIGHT, 'leftside': motion_sensor.LEFT}
    return motion_sensor.up_face() == m.get(f, motion_sensor.FRONT)

def _gesture(g):
    m = {'shake': motion_sensor.SHAKEN, 'tapped': motion_sensor.TAPPED, 'freefall': motion_sensor.FALLING}
    return motion_sensor.gesture() == m.get(g, motion_sensor.SHAKEN)

def _angle(axis):
    t = motion_sensor.tilt_angles()
    return int({'yaw': -t[0], 'pitch': t[1], 'roll': t[2]}.get(axis, 0) / 10)

def _tilted(v):
    p, r = _angle('pitch'), _angle('roll')
    v = int(_n(v))
    return (v == 1 and p < -15) or (v == 2 and p > 15) or (v == 3 and r < -15) or (v == 4 and r > 15) or (v == 5 and (abs(p) > 15 or abs(r) > 15))

def _dcmp(d, op, v):
    v = _n(v)
    return d < v if op == '<' else d > v if op == '>' else abs(d - v) < 1

def _set_pair(s):
    s = str(s).upper()
    try:
        motor_pair.unpair(motor_pair.PAIR_1)
    except Exception:
        pass
    motor_pair.pair(motor_pair.PAIR_1, getattr(port, s[0]), getattr(port, s[1]))
    _mv['pair'] = s

def _steer(s, value, unit):
    _pair()
    v = int(1000 * _mv['spd'] / 100)
    x = _n(value)
    if unit == 'seconds':
        return motor_pair.move_for_time(motor_pair.PAIR_1, int(x * 1000), int(_n(s)), velocity=v)
    x = x * (360 if unit == 'rotations' else 1)
    if x < 0:
        x, v = -x, -v
    return motor_pair.move_for_degrees(motor_pair.PAIR_1, int(x), int(_n(s)), velocity=v)

def _n(x):
    try:
        return float(x) if '.' in str(x) or 'e' in str(x).lower() else int(x)
    except Exception:
        try:
            return float(x)
        except Exception:
            return 0

def _eq(a, b):
    try:
        return float(a) == float(b)
    except Exception:
        return str(a).lower() == str(b).lower()

def _cmp(a, b):
    try:
        return float(a) - float(b)
    except Exception:
        sa, sb = str(a).lower(), str(b).lower()
        return (sa > sb) - (sa < sb)

def _max(p):
    try:
        import device
        return ${MOTOR_MAX}.get(device.id(p), 1050)
    except Exception:
        return 1050

def _vel(p, sign=1):
    return int(sign * _max(p) * max(-100, min(100, _spd.get(p, 75))) / 100)

def _spd_set(ps, v):
    for p in ps:
        _spd[p] = _n(v)

def _turn(ps, sign, value, unit):
    last = None
    for p in ps:
        v = _vel(p, sign)
        if unit == 'seconds':
            last = motor.run_for_time(p, int(_n(value) * 1000), v, stop=_stop.get(p, motor.BRAKE))
        else:
            d = _n(value) * (360 if unit == 'rotations' else 1)
            if d < 0:
                d, v = -d, -v
            last = motor.run_for_degrees(p, int(d), v, stop=_stop.get(p, motor.BRAKE))
    return last

def _pair():
    if _mv['pair'] is None:
        _mv['pair'] = (port.A, port.B)
        motor_pair.pair(motor_pair.PAIR_1, port.A, port.B)

def _move(sign, value, unit):
    _pair()
    v = int(sign * 1000 * _mv['spd'] / 100)
    x = _n(value)
    if unit == 'seconds':
        return motor_pair.move_for_time(motor_pair.PAIR_1, int(x * 1000), 0, velocity=v)
    if unit == 'cm':
        x = x / _mv['cm'] * 360
    elif unit == 'in':
        x = x * 2.54 / _mv['cm'] * 360
    elif unit == 'rotations':
        x = x * 360
    if x < 0:
        x, v = -x, -v
    return motor_pair.move_for_degrees(motor_pair.PAIR_1, int(x), 0, velocity=v)

def _img(s):
    return [int(c) * 100 // 9 for c in s]

def _hz(n):
    return int(440 * 2 ** ((_n(n) - 69) / 12))

def _dist(p, unit):
    d = distance_sensor.distance(p)
    if d < 0:
        return 0 if unit == '%' else 200
    if unit == 'in':
        return round(d / 25.4, 1)
    if unit == '%':
        return min(100, d // 20)
    return round(d / 10, 1)

def _pressed(p, how):
    if how == 'released':
        return not force_sensor.pressed(p)
    if how == 'hardpressed':
        return force_sensor.force(p) >= 90
    return force_sensor.pressed(p)

def _btn(b, how):
    p = button.pressed(button.LEFT if b == 'left' else button.RIGHT) > 0
    return p if how == 'pressed' else not p

def _rotate(sign):
    light_matrix.set_orientation((light_matrix.get_orientation() + sign) % 4)

def _math(op, x):
    x = _n(x)
    f = {'abs': abs, 'floor': math.floor, 'ceiling': math.ceil, 'sqrt': math.sqrt,
         'sin': lambda v: math.sin(math.radians(v)), 'cos': lambda v: math.cos(math.radians(v)),
         'tan': lambda v: math.tan(math.radians(v)), 'asin': lambda v: math.degrees(math.asin(v)),
         'acos': lambda v: math.degrees(math.acos(v)), 'atan': lambda v: math.degrees(math.atan(v)),
         'ln': math.log, 'log': lambda v: math.log(v) / math.log(10), 'e ^': math.exp, '10 ^': lambda v: 10 ** v}
    try:
        return f[op](x)
    except Exception:
        return 0

def _rand(a, b):
    a, b = _n(a), _n(b)
    if a > b:
        a, b = b, a
    if isinstance(a, int) and isinstance(b, int):
        return random.randint(a, b)
    return a + random.random() * (b - a)

async def _until(f):
    while not f():
        await runloop.sleep_ms(10)
`;

const pyStr = (s: unknown) => JSON.stringify(String(s ?? ''));

export interface GenResult {
  code: string;
  /** 바꾸지 못한 블록 이름 */
  unknown: string[];
}

export function blocksToPython(blocks: SBlocks, varNames: Record<string, string>): GenResult {
  const get = (id: unknown) => (typeof id === 'string' ? (blocks[id] as SBlock | undefined) : undefined);
  const unknown = new Set<string>();
  const procs = new Map<string, string>(); // proccode → 함수 이름
  let procArgs: Map<string, string> = new Map(); // 인자 이름 → 파이썬 이름
  let tmp = 0;

  const vname = (id: string, name?: string) => pyStr(varNames[id] ?? name ?? id);
  const field = (b: SBlock, k: string) => String(b.fields?.[k]?.[0] ?? '');

  /** 입력 안의 메뉴 값 그대로 (그림자 블록의 칸) */
  function menuVal(b: SBlock, k: string): string | null {
    const inp = b.inputs?.[k] as In | undefined;
    if (!inp) return null;
    const ref = inp[0] === 1 ? inp[1] : inp[0] === 3 ? inp[2] : null;
    const sh = get(ref);
    if (inp[0] !== 1 && get(inp[1])) return null; // 블록이 끼워짐
    if (!sh) return null;
    const f = Object.values(sh.fields ?? {})[0];
    return f ? String(f[0]) : null;
  }

  function ports(b: SBlock, k: string): string {
    const v = menuVal(b, k);
    if (v !== null) return `[${v.replace(/[^A-F]/gi, '').toUpperCase().split('').map((p) => `port.${p}`).join(', ') || 'port.A'}]`;
    return `[getattr(port, str(c).upper()) for c in str(${val(b, k)}) if str(c).upper() in 'ABCDEF']`;
  }
  function port1(b: SBlock, k: string): string {
    const v = menuVal(b, k);
    if (v !== null) return `port.${(v.replace(/[^A-F]/gi, '').toUpperCase() || 'A')[0]}`;
    return `getattr(port, str(${val(b, k)}).upper()[0])`;
  }

  /** 값 식 */
  function val(b: SBlock, k: string): string {
    const inp = b.inputs?.[k] as In | undefined;
    if (!inp) return '0';
    const main = inp[1];
    if (Array.isArray(main)) return prim(main as unknown[]);
    const blk = get(main);
    if (!blk) return '0';
    return expr(String(main), blk);
  }
  function prim(p: unknown[]): string {
    const t = Number(p[0]);
    if (t === 12) return `V[${vname(String(p[2]), String(p[1]))}]`;
    if (t === 13) return `[]`;
    const s = String(p[1] ?? '');
    if (t >= 4 && t <= 8 && s !== '' && !isNaN(Number(s))) return s;
    return pyStr(s);
  }
  function cond(b: SBlock, k: string): string {
    const inp = b.inputs?.[k] as In | undefined;
    if (!inp || !get(inp[1])) return 'False';
    return `(${val(b, k)})`;
  }

  function expr(_id: string, b: SBlock): string {
    if (b.shadow) {
      const f = Object.values(b.fields ?? {})[0];
      const s = b.opcode === 'flippermove_rotation-wheel' ? steerNum(f?.[0]) : String(f?.[0] ?? '');
      return !isNaN(Number(s)) && s !== '' ? s : pyStr(s);
    }
    switch (b.opcode) {
      case 'operator_add': return `(_n(${val(b, 'NUM1')}) + _n(${val(b, 'NUM2')}))`;
      case 'operator_subtract': return `(_n(${val(b, 'NUM1')}) - _n(${val(b, 'NUM2')}))`;
      case 'operator_multiply': return `(_n(${val(b, 'NUM1')}) * _n(${val(b, 'NUM2')}))`;
      case 'operator_divide': return `(_n(${val(b, 'NUM1')}) / (_n(${val(b, 'NUM2')}) or float('inf')))`;
      case 'operator_random': return `_rand(${val(b, 'FROM')}, ${val(b, 'TO')})`;
      case 'operator_gt': return `(_cmp(${val(b, 'OPERAND1')}, ${val(b, 'OPERAND2')}) > 0)`;
      case 'operator_lt': return `(_cmp(${val(b, 'OPERAND1')}, ${val(b, 'OPERAND2')}) < 0)`;
      case 'operator_equals': return `_eq(${val(b, 'OPERAND1')}, ${val(b, 'OPERAND2')})`;
      case 'operator_and': return `(${cond(b, 'OPERAND1')} and ${cond(b, 'OPERAND2')})`;
      case 'operator_or': return `(${cond(b, 'OPERAND1')} or ${cond(b, 'OPERAND2')})`;
      case 'operator_not': return `(not ${cond(b, 'OPERAND')})`;
      case 'operator_mathop': return `_math(${pyStr(field(b, 'OPERATOR'))}, ${val(b, 'NUM')})`;
      case 'flippermotor_absolutePosition': return `motor.absolute_position(${port1(b, 'PORT')})`;
      case 'flippermoremotor_position': return `motor.relative_position(${port1(b, 'PORT')})`;
      case 'flippersensors_isColor': return `(color_sensor.color(${port1(b, 'PORT')}) == _n(${val(b, 'VALUE')}))`;
      case 'flippersensors_reflectivity': return `color_sensor.reflection(${port1(b, 'PORT')})`;
      case 'flippersensors_distance': return `_dist(${port1(b, 'PORT')}, ${pyStr(field(b, 'UNIT'))})`;
      case 'flippersensors_isPressed': return `_pressed(${port1(b, 'PORT')}, ${pyStr(field(b, 'OPTION'))})`;
      case 'flippersensors_force': return field(b, 'UNIT') === 'newton' ? `(force_sensor.force(${port1(b, 'PORT')}) / 10)` : `force_sensor.force(${port1(b, 'PORT')})`;
      case 'flippersensors_buttonIsPressed': return `_btn(${pyStr(field(b, 'BUTTON'))}, ${pyStr(field(b, 'EVENT'))})`;
      case 'flippermotor_speed': return `int(motor.velocity(${port1(b, 'PORT')}) * 100 / _max(${port1(b, 'PORT')}))`;
      case 'flippersensors_color': return `color_sensor.color(${port1(b, 'PORT')})`;
      case 'flippersensors_isReflectivity': return `_dcmp(color_sensor.reflection(${port1(b, 'PORT')}), ${pyStr(field(b, 'COMPARATOR'))}, ${val(b, 'VALUE')})`;
      case 'flippersensors_isDistance': return `_dcmp(_dist(${port1(b, 'PORT')}, ${pyStr(field(b, 'UNIT'))}), ${pyStr(field(b, 'COMPARATOR'))}, ${val(b, 'VALUE')})`;
      case 'flippersensors_isTilted': return `_tilted(${val(b, 'VALUE')})`;
      case 'flippersensors_isorientation': return `_face(${pyStr(field(b, 'ORIENTATION'))})`;
      case 'flippersensors_ismotion': return `_gesture(${pyStr(field(b, 'MOTION'))})`;
      case 'flippersensors_orientationAxis': return `_angle(${pyStr(field(b, 'AXIS'))})`;
      case 'flippersensors_timer': return `round(_timer(), 2)`;
      case 'sound_volume': return '_vol[0]';
      case 'flipperoperator_isInBetween': return `(_n(${val(b, 'LOW')}) <= _n(${val(b, 'VALUE')}) <= _n(${val(b, 'HIGH')}))`;
      case 'operator_join': return `(str(${val(b, 'STRING1')}) + str(${val(b, 'STRING2')}))`;
      case 'operator_mod': return `(_n(${val(b, 'NUM1')}) % (_n(${val(b, 'NUM2')}) or 1))`;
      case 'operator_round': return `round(_n(${val(b, 'NUM')}))`;
      case 'argument_reporter_string_number':
      case 'argument_reporter_boolean': return procArgs.get(field(b, 'VALUE')) ?? '0';
      case 'data_variable': {
        const f = b.fields?.VARIABLE;
        return `V[${vname(String(f?.[1] ?? ''), String(f?.[0] ?? ''))}]`;
      }
      default:
        unknown.add(b.opcode);
        return '0';
    }
  }

  /** 한 블록 → 줄들 */
  function stmt(b: SBlock, ind: string): string[] {
    const P = (s: string) => [`${ind}${s}`];
    const loopTail = `${ind}    await runloop.sleep_ms(0)`;
    switch (b.opcode) {
      case 'flippermotor_motorTurnForDirection': {
        const dir = menuVal(b, 'DIRECTION') === 'counterclockwise' ? -1 : 1;
        return P(`await _turn(${ports(b, 'PORT')}, ${dir}, ${val(b, 'VALUE')}, ${pyStr(field(b, 'UNIT'))})`);
      }
      case 'flippermotor_motorStartDirection': {
        const dir = menuVal(b, 'DIRECTION') === 'counterclockwise' ? -1 : 1;
        return P(`for _p in ${ports(b, 'PORT')}: motor.run(_p, _vel(_p, ${dir}))`);
      }
      case 'flippermotor_motorStop': return P(`for _p in ${ports(b, 'PORT')}: motor.stop(_p, stop=_stop.get(_p, motor.BRAKE))`);
      case 'flippermotor_motorSetSpeed': return P(`_spd_set(${ports(b, 'PORT')}, ${val(b, 'SPEED')})`);
      case 'flippermotor_motorGoDirectionToPosition': {
        const d = field(b, 'DIRECTION');
        const c = d === 'clockwise' ? 'motor.CLOCKWISE' : d === 'counterclockwise' ? 'motor.COUNTERCLOCKWISE' : 'motor.SHORTEST_PATH';
        const v = `_t${tmp++}`;
        return [`${ind}${v} = None`, `${ind}for _p in ${ports(b, 'PORT')}: ${v} = motor.run_to_absolute_position(_p, int(_n(${val(b, 'POSITION')})) % 360, abs(_vel(_p)), direction=${c}, stop=_stop.get(_p, motor.BRAKE))`, `${ind}if ${v}: await ${v}`];
      }
      case 'flippermoremotor_motorGoToRelativePosition': {
        const v = `_t${tmp++}`;
        return [`${ind}${v} = None`, `${ind}for _p in ${ports(b, 'PORT')}: ${v} = motor.run_to_relative_position(_p, int(_n(${val(b, 'POSITION')})), int(_max(_p) * _n(${val(b, 'SPEED')}) / 100), stop=_stop.get(_p, motor.BRAKE))`, `${ind}if ${v}: await ${v}`];
      }
      case 'flippermoremotor_motorSetDegreeCounted': return P(`for _p in ${ports(b, 'PORT')}: motor.reset_relative_position(_p, int(_n(${val(b, 'VALUE')})))`);
      case 'flippermoremotor_motorSetStopMethod': return P(`for _p in ${ports(b, 'PORT')}: _stop[_p] = ${Number(field(b, 'STOP')) || 0}`);
      case 'flippermove_move': {
        const dir = menuVal(b, 'DIRECTION') === 'back' ? -1 : 1;
        return P(`await _move(${dir}, ${val(b, 'VALUE')}, ${pyStr(field(b, 'UNIT'))})`);
      }
      case 'flippermove_steer': return P(`await _steer(${val(b, 'STEERING')}, ${val(b, 'VALUE')}, ${pyStr(field(b, 'UNIT'))})`);
      case 'flippermove_startSteer': return [`${ind}_pair()`, `${ind}motor_pair.move(motor_pair.PAIR_1, int(_n(${val(b, 'STEERING')})), velocity=int(1000 * _mv['spd'] / 100))`];
      case 'flippermove_stopMove': return [`${ind}_pair()`, `${ind}motor_pair.stop(motor_pair.PAIR_1)`];
      case 'flippermove_movementSpeed': return P(`_mv['spd'] = max(-100, min(100, _n(${val(b, 'SPEED')})))`);
      case 'flippermove_setMovementPair': return P(`_set_pair(${val(b, 'PAIR')})`);
      case 'flippermove_setDistance': return P(`_mv['cm'] = _n(${val(b, 'DISTANCE')})${field(b, 'UNIT') === 'inches' ? ' * 2.54' : ''}`);
      case 'flippermoremove_startDualSpeed': return [`${ind}_pair()`, `${ind}motor_pair.move_tank(motor_pair.PAIR_1, int(10 * _n(${val(b, 'LEFT')})), int(10 * _n(${val(b, 'RIGHT')})))`];
      case 'flipperlight_lightDisplaySetOrientation': return P(`light_matrix.set_orientation([0, 3, 1, 2][(int(_n(${val(b, 'ORIENTATION')})) - 1) % 4])`);
      case 'flipperlight_lightDisplaySetBrightness': return P(`_bri[0] = max(0, min(100, int(_n(${val(b, 'BRIGHTNESS')}))))`);
      case 'flipperlight_lightDisplaySetPixel': return P(`light_matrix.set_pixel(int(_n(${val(b, 'X')})) - 1, int(_n(${val(b, 'Y')})) - 1, max(0, min(100, int(_n(${val(b, 'BRIGHTNESS')})))))`);
      case 'flipperlight_ultrasonicLightUp': return P(`distance_sensor.show(${port1(b, 'PORT')}, [int(_n(x)) for x in str(${val(b, 'VALUE')}).split()][:4])`);
      case 'flippersensors_resetYaw': return P('motion_sensor.reset_yaw(0)');
      case 'flippersensors_resetTimer': return P('_t0[0] = time.ticks_ms()');
      case 'sound_changevolumeby': return P(`_vol[0] = max(0, min(100, _vol[0] + int(_n(${val(b, 'VOLUME')}))))`);
      case 'flippercontrol_stopOtherStacks': return P('pass  # 다른 줄 멈추기 (아직)');
      case 'flipperlight_lightDisplayImageOn': return P(`light_matrix.show(_img(${matrixArg(b)}))`);
      case 'flipperlight_lightDisplayImageOnForTime': return [`${ind}light_matrix.show(_img(${matrixArg(b)}))`, `${ind}await runloop.sleep_ms(int(_n(${val(b, 'VALUE')}) * 1000))`, `${ind}light_matrix.clear()`];
      case 'flipperlight_lightDisplayText': return P(`await light_matrix.write(str(${val(b, 'TEXT')}))`);
      case 'flipperlight_lightDisplayOff': return P('light_matrix.clear()');
      case 'flipperlight_lightDisplayRotate': return P(`_rotate(${menuVal(b, 'DIRECTION') === 'counterclockwise' ? -1 : 1})`);
      case 'flipperlight_centerButtonLight': return P(`light.color(light.POWER, int(_n(${val(b, 'COLOR')})))`);
      case 'flippersound_beepForTime': return P(`await sound.beep(_hz(${val(b, 'NOTE')}), int(_n(${val(b, 'DURATION')}) * 1000), _vol[0])`);
      case 'flippersound_beep': return P(`sound.beep(_hz(${val(b, 'NOTE')}), 600000, _vol[0])`);
      case 'flippersound_stopSound': return P('sound.stop()');
      case 'sound_setvolumeto': return P(`_vol[0] = max(0, min(100, int(_n(${val(b, 'VOLUME')}))))`);
      case 'event_broadcast': return P(`_msg[${val(b, 'BROADCAST_INPUT')}] = _msg.get(${val(b, 'BROADCAST_INPUT')}, 0) + 1`);
      case 'control_wait': return P(`await runloop.sleep_ms(int(_n(${val(b, 'DURATION')}) * 1000))`);
      case 'control_wait_until': return P(`await _until(lambda: ${cond(b, 'CONDITION')})`);
      case 'control_repeat': return [`${ind}for _ in range(int(_n(${val(b, 'TIMES')}))):`, ...body(b, 'SUBSTACK', ind + '    '), loopTail];
      case 'control_forever': return [`${ind}while True:`, ...body(b, 'SUBSTACK', ind + '    '), loopTail];
      case 'control_repeat_until': return [`${ind}while not ${cond(b, 'CONDITION')}:`, ...body(b, 'SUBSTACK', ind + '    '), loopTail];
      case 'control_if': return [`${ind}if ${cond(b, 'CONDITION')}:`, ...body(b, 'SUBSTACK', ind + '    ')];
      case 'control_if_else': return [`${ind}if ${cond(b, 'CONDITION')}:`, ...body(b, 'SUBSTACK', ind + '    '), `${ind}else:`, ...body(b, 'SUBSTACK2', ind + '    ')];
      case 'flippercontrol_stop': return P(field(b, 'STOP_OPTION') === 'this stack' ? 'return' : 'raise SystemExit');
      case 'data_setvariableto': {
        const f = b.fields?.VARIABLE;
        return P(`V[${vname(String(f?.[1] ?? ''), String(f?.[0] ?? ''))}] = ${val(b, 'VALUE')}`);
      }
      case 'data_changevariableby': {
        const f = b.fields?.VARIABLE;
        const k = `V[${vname(String(f?.[1] ?? ''), String(f?.[0] ?? ''))}]`;
        return P(`${k} = _n(${k}) + _n(${val(b, 'VALUE')})`);
      }
      case 'procedures_call': {
        const code = String(b.mutation?.proccode ?? '');
        const ids = parseList(b.mutation?.argumentids);
        const fn = procs.get(code);
        if (!fn) return P('pass');
        return P(`await ${fn}(${ids.map((id) => (b.inputs?.[id] ? val(b, id) : '0')).join(', ')})`);
      }
      default:
        unknown.add(b.opcode);
        return P(`pass  # ${b.opcode}`);
    }
  }

  function matrixArg(b: SBlock): string {
    const v = menuVal(b, 'MATRIX');
    return v !== null ? pyStr(v.padEnd(25, '0').slice(0, 25)) : `str(${val(b, 'MATRIX')})`;
  }
  /** 조건이 참이 되는 순간마다 (스크래치 모자 블록처럼) */
  function edge(fn: string, c: string, inner: string[]): string[] {
    return [`async def ${fn}():`, '    while True:', `        await _until(lambda: not (${c}))`, `        await _until(lambda: ${c})`, ...bodyOf(inner, '        '), ''];
  }

  function chain(first: unknown, ind: string): string[] {
    const out: string[] = [];
    let b = get(first);
    while (b) {
      out.push(...stmt(b, ind));
      b = get(b.next);
    }
    return out;
  }
  function body(b: SBlock, k: string, ind: string): string[] {
    const inp = b.inputs?.[k] as In | undefined;
    const lines = inp ? chain(inp[1], ind) : [];
    return lines.length ? lines : [`${ind}pass`];
  }

  // 내 블록 먼저 이름 정하기
  let pn = 0;
  const defs: SBlock[] = [];
  for (const b of Object.values(blocks)) {
    if (Array.isArray(b)) continue;
    const sb = b as SBlock;
    if (sb.opcode === 'procedures_definition') {
      const proto = get(sb.inputs?.custom_block?.[1]);
      const code = String(proto?.mutation?.proccode ?? '');
      if (!procs.has(code)) procs.set(code, `my_${pn++}`);
      defs.push(sb);
    }
  }

  const lines: string[] = [HEAD];
  // 변수
  lines.push(`V = {${Object.entries(varNames).map(([, n]) => `${pyStr(n)}: 0`).join(', ')}}`, '');

  for (const d of defs) {
    const proto = get(d.inputs?.custom_block?.[1]);
    const code = String(proto?.mutation?.proccode ?? '');
    const names = parseList(proto?.mutation?.argumentnames);
    procArgs = new Map(names.map((n, i) => [n, `a${i}`]));
    lines.push(`async def ${procs.get(code)}(${names.map((_, i) => `a${i}`).join(', ')}):  # ${code}`, ...bodyOf(chain(d.next, '    ')), '');
  }
  procArgs = new Map();

  const starts: string[] = [];
  let hn = 0;
  for (const raw of Object.values(blocks)) {
    if (Array.isArray(raw)) continue;
    const b = raw as SBlock;
    if (!b.topLevel || b.shadow) continue;
    const fn = `stack_${hn++}`;
    const inner = chain(b.next, '        ');
    switch (b.opcode) {
      case 'flipperevents_whenProgramStarts':
        lines.push(`async def ${fn}():`, ...bodyOf(chain(b.next, '    ')), '');
        break;
      case 'flipperevents_whenButton': {
        const c = `_btn(${pyStr(field(b, 'BUTTON'))}, ${pyStr(field(b, 'EVENT'))})`;
        lines.push(`async def ${fn}():`, '    while True:', `        await _until(lambda: not ${c})`, `        await _until(lambda: ${c})`, ...bodyOf(inner, '        '), '');
        break;
      }
      case 'flipperevents_whenPressed': {
        const c = `_pressed(${port1(b, 'PORT')}, ${pyStr(field(b, 'OPTION'))})`;
        lines.push(`async def ${fn}():`, '    while True:', `        await _until(lambda: not ${c})`, `        await _until(lambda: ${c})`, ...bodyOf(inner, '        '), '');
        break;
      }
      case 'flipperevents_whenColor':
        lines.push(...edge(fn, `color_sensor.color(${port1(b, 'PORT')}) == _n(${val(b, 'OPTION')})`, inner));
        break;
      case 'flipperevents_whenDistance':
        lines.push(...edge(fn, `_dcmp(_dist(${port1(b, 'PORT')}, ${pyStr(field(b, 'UNIT'))}), ${pyStr(field(b, 'COMPARATOR'))}, ${val(b, 'VALUE')})`, inner));
        break;
      case 'flipperevents_whenTilted':
        lines.push(...edge(fn, `_tilted(${val(b, 'VALUE')})`, inner));
        break;
      case 'flipperevents_whenOrientation':
        lines.push(...edge(fn, `_face(${pyStr(field(b, 'VALUE'))})`, inner));
        break;
      case 'flipperevents_whenGesture':
        lines.push(...edge(fn, `_gesture(${pyStr(field(b, 'EVENT'))})`, inner));
        break;
      case 'flipperevents_whenCondition':
        lines.push(...edge(fn, cond(b, 'CONDITION'), inner));
        break;
      case 'flipperevents_whenTimer':
        lines.push(`async def ${fn}():`, `    await _until(lambda: _timer() > _n(${val(b, 'VALUE')}))`, ...bodyOf(chain(b.next, '    ')), '');
        break;
      case 'event_whenbroadcastreceived': {
        const m = pyStr(field(b, 'BROADCAST_OPTION'));
        lines.push(`async def ${fn}():`, `    seen = _msg.get(${m}, 0)`, '    while True:', `        await _until(lambda: _msg.get(${m}, 0) != seen)`, `        seen = _msg.get(${m}, 0)`, ...bodyOf(inner, '        '), '');
        break;
      }
      default:
        continue; // 시작 블록 없는 묶음 · 정의 · 혼자 놓인 값 블록은 돌지 않음 (스파이크 앱과 같음)
    }
    starts.push(fn);
  }
  lines.push('async def main():', `    await runloop.run(${starts.map((s) => `${s}()`).join(', ') || 'runloop.sleep_ms(0)'})`, '', 'runloop.run(main())', '');
  // runloop.run 안에서 runloop.run 은 안 됨 → 바로 여러 개를 넘김
  const code = lines.join('\n').replace(/async def main\(\):\n {4}await runloop\.run\((.*)\)\n\nrunloop\.run\(main\(\)\)/, 'runloop.run($1)');
  return { code, unknown: [...unknown] };
}

function bodyOf(lines: string[], ind = '    '): string[] {
  return lines.length ? lines : [`${ind}pass`];
}

function parseList(s: unknown): string[] {
  try {
    const v = typeof s === 'string' ? JSON.parse(s) : s;
    return Array.isArray(v) ? v.map(String) : [];
  } catch {
    return [];
  }
}
