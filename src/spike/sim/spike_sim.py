# 가상 허브 — 스파이크 앱 3 파이썬 모듈(hub · motor · runloop …)을 브라우저 안 파이썬(Pyodide)에 만든다.
# 모터 · 센서 · 단추 값은 자바스크립트 쪽 모형(_hw)이 갖고 있고, 여기서는 부르기만 한다.
import sys, types, asyncio, time as _time
import _hw

_T0 = _time.monotonic()


def _ms():
    return int((_time.monotonic() - _T0) * 1000)


class _Stop(Exception):
    pass


class _Wait:
    """await 할 수 있는 것 — 일은 이미 시작됐고, cond() 가 참이 될 때까지 기다림"""
    __slots__ = ('cond', 'val')

    def __init__(self, cond, val=0):
        self.cond = cond
        self.val = val

    def __await__(self):
        while not self.cond():
            yield from asyncio.sleep(0.01).__await__()
        return self.val


def _after(ms, val=0):
    end = _ms() + max(0, ms)
    return _Wait(lambda: _ms() >= end, val)


def _mod(name, **kw):
    m = types.ModuleType(name)
    m.__dict__.update(kw)
    sys.modules[name] = m
    return m


def _port(p):
    p = int(p)
    if p < 0 or p > 5:
        raise ValueError('port')
    return p


# ---------- runloop ----------
_tasks = []


async def _guard(c):
    try:
        return await c
    except SystemExit:
        raise _Stop()


def _run(*fns):
    for f in fns:
        _tasks.append(asyncio.ensure_future(_guard(f)))


async def _sleep_ms(duration):
    await asyncio.sleep(max(0, duration) / 1000)


async def _until(function, timeout=0):
    t = _ms()
    while not function():
        if timeout and _ms() - t >= timeout:
            return False
        await asyncio.sleep(0.01)
    return True


async def _wait_all():
    try:
        while _tasks:
            ts = list(_tasks)
            _tasks.clear()
            await asyncio.gather(*ts)
    except _Stop:
        pass
    finally:
        _cancel_all()


def _cancel_all():
    for t in list(_tasks):
        t.cancel()
    _tasks.clear()
    try:
        me = asyncio.current_task()
    except RuntimeError:
        me = None
    for t in asyncio.all_tasks():
        if t is not me:
            t.cancel()
    _hw.all_stop()


runloop = _mod('runloop', run=_run, sleep_ms=_sleep_ms, until=_until)

# ---------- time (MicroPython 꼴) ----------
_time.ticks_ms = _ms
_time.ticks_us = lambda: int((_time.monotonic() - _T0) * 1000000)
_time.ticks_diff = lambda a, b: a - b
_time.ticks_add = lambda a, b: a + b


def _sleep_block(ms):
    end = _ms() + ms
    while _ms() < end:
        pass


_time.sleep_ms = _sleep_block

# ---------- 5×5 화면 ----------
_FONT = {
    'A': '.##..#..#.####.#..#.#..#.', 'B': '###..#..#.###..#..#.###..', 'C': '.###.#....#....#.....###.',
    'D': '###..#..#.#..#.#..#.###..', 'E': '####.#....###..#....####.', 'F': '####.#....###..#....#....',
    'G': '.###.#....#.##.#..#..###.', 'H': '#..#.#..#.####.#..#.#..#.', 'I': '###...#....#....#...###..',
    'J': '..##....#....#.#..#..##..', 'K': '#..#.#.#..##...#.#..#..#.', 'L': '#....#....#....#....####.',
    'M': '#...###.###.#.##...##...#', 'N': '#...###..##.#.##..###...#', 'O': '.##..#..#.#..#.#..#..##..',
    'P': '###..#..#.###..#....#....', 'Q': '.##..#..#.#..#..##.....#.', 'R': '###..#..#.###..#.#..#..#.',
    'S': '.###.#.....##.....#.###..', 'T': '#####..#....#....#....#..', 'U': '#..#.#..#.#..#.#..#..##..',
    'V': '#...##...#.#.#..#.#...#..', 'W': '#...##...##.#.##.#.##.#.#', 'X': '#..#.#..#..##..#..#.#..#.',
    'Y': '#...#.#.#...#....#....#..', 'Z': '####....#...#...#...####.',
    '0': '.##..#..#.#..#.#..#..##..', '1': '..#...##....#....#...###.', '2': '###......#.##..#....####.',
    '3': '###......#.##.....#.###..', '4': '#..#.#..#.####....#....#.', '5': '####.#....###.....#.###..',
    '6': '.##..#....###..#..#..##..', '7': '####....#...#...#....#...', '8': '.##..#..#..##..#..#..##..',
    '9': '.##..#..#..###....#..##..', ' ': '.........................', '!': '..#....#....#.........#..',
    '?': '.##.....#...#.........#..', '.': '......................#..', ',': '.................#...#...',
    '-': '..........###............', '+': '.......#...###...#.......', ':': '.......#.........#.......',
    '=': '.....####.......####.....', "'": '..#....#.................', '"': '.#.#..#.#................',
    '(': '...#...#....#.....#.....#', ')': '.#.....#.....#....#...#..', '/': '....#...#...#...#...#....',
    '*': '.....#.#...#...#.#.......', '<': '...#...#...#.....#.....#.', '>': '.#.....#.....#...#...#...',
    '_': '....................#####', '#': '.#.#.#####.#.#.#####.#.#.', '%': '##..###.#...#...#.###..##',
}

# IMAGE_… (1 부터, 이름 순서는 스파이크 앱 3 과 같음)
_IMG = [
    ('HEART', '.#.#./#####/#####/.###./..#..'),
    ('HEART_SMALL', '...../.#.#./.###./..#../.....'),
    ('HAPPY', '...../.#.#./...../#...#/.###.'),
    ('SMILE', '...../...../...../#...#/.###.'),
    ('SAD', '...../.#.#./...../.###./#...#'),
    ('CONFUSED', '...../.#.#./...../.#.#./#.#.#'),
    ('ANGRY', '#...#/.#.#./...../#####/#.#.#'),
    ('ASLEEP', '...../##.##/...../.###./.....'),
    ('SURPRISED', '.#.#./...../..#../.#.#./..#..'),
    ('SILLY', '#...#/...../#####/...##/...##'),
    ('FABULOUS', '#####/##.##/...../.#.#./.###.'),
    ('MEH', '.#.#./...../...#./..#../.#...'),
    ('YES', '...../....#/...#./#.#../.#...'),
    ('NO', '#...#/.#.#./..#../.#.#./#...#'),
    ('CLOCK12', '..#../..#../..#../...../.....'),
    ('CLOCK1', '...#./...#./..#../...../.....'),
    ('CLOCK2', '...../...##/..#../...../.....'),
    ('CLOCK3', '...../...../..###/...../.....'),
    ('CLOCK4', '...../...../..#../...##/.....'),
    ('CLOCK5', '...../...../..#../...#./...#.'),
    ('CLOCK6', '...../...../..#../..#../..#..'),
    ('CLOCK7', '...../...../..#../.#.../.#...'),
    ('CLOCK8', '...../...../..#../##.../.....'),
    ('CLOCK9', '...../...../###../...../.....'),
    ('CLOCK10', '...../##.../..#../...../.....'),
    ('CLOCK11', '.#.../.#.../..#../...../.....'),
    ('ARROW_N', '..#../.###./#.#.#/..#../..#..'),
    ('ARROW_NE', '..###/...##/..#.#/.#.../#....'),
    ('ARROW_E', '..#../...#./#####/...#./..#..'),
    ('ARROW_SE', '#..../.#.../..#.#/...##/..###'),
    ('ARROW_S', '..#../..#../#.#.#/.###./..#..'),
    ('ARROW_SW', '....#/...#./#.#../##.../###..'),
    ('ARROW_W', '..#../.#.../#####/.#.../..#..'),
    ('ARROW_NW', '###../##.../#.#../...#./....#'),
    ('GO_RIGHT', '..#../...#./#####/...#./..#..'),
    ('GO_LEFT', '..#../.#.../#####/.#.../..#..'),
    ('GO_UP', '..#../.###./#####/...../.....'),
    ('GO_DOWN', '...../...../#####/.###./..#..'),
    ('TRIANGLE', '...../..#../.#.#./#####/.....'),
    ('TRIANGLE_LEFT', '#..../##.../#.#../#..#./#####'),
    ('CHESSBOARD', '.#.#./#.#.#/.#.#./#.#.#/.#.#.'),
    ('DIAMOND', '..#../.#.#./#...#/.#.#./..#..'),
    ('DIAMOND_SMALL', '...../..#../.#.#./..#../.....'),
    ('SQUARE', '#####/#...#/#...#/#...#/#####'),
    ('SQUARE_SMALL', '...../.###./.#.#./.###./.....'),
    ('RABBIT', '#.#../#.#../####./##.#./####.'),
    ('COW', '#...#/#...#/#####/.###./..#..'),
    ('MUSIC_CROTCHET', '..#../..#../..#../###../###..'),
    ('MUSIC_QUAVER', '..#../..##./..#.#/###../###..'),
    ('MUSIC_QUAVERS', '.####/.#..#/.#..#/##.##/##.##'),
    ('PITCHFORK', '#.#.#/#.#.#/#####/..#../..#..'),
    ('XMAS', '..#../.###./..#../.###./#####'),
    ('PACMAN', '.####/##.#./###../####./.####'),
    ('TARGET', '..#../.###./##.##/.###./..#..'),
    ('TSHIRT', '##.##/#####/.###./.###./.###.'),
    ('ROLLERSKATE', '...##/...##/#####/#####/.#.#.'),
    ('DUCK', '.##../###../.####/.###./.....'),
    ('HOUSE', '..#../.###./#####/.###./.#.#.'),
    ('TORTOISE', '...../.###./#####/.#.#./.....'),
    ('BUTTERFLY', '##.##/#####/..#../#####/##.##'),
    ('STICKFIGURE', '..#../#####/..#../.#.#./#...#'),
    ('GHOST', '#####/#.#.#/#####/#####/#.#.#'),
    ('SWORD', '..#../..#../..#../.###./..#..'),
    ('GIRAFFE', '##.../.#.../.#.../.###./.#.#.'),
    ('SKULL', '.###./#.#.#/#####/.###./.###.'),
    ('UMBRELLA', '.###./#####/..#../#.#../.##..'),
    ('SNAKE', '##.../##.##/.#.#./.###./.....'),
]


def _bits(s):
    s = s.replace('/', '')
    return [100 if c == '#' else 0 for c in s.ljust(25, '.')[:25]]


_px = [0] * 25
_orient = [0]
_scroll = [None]


def _push():
    o = _orient[0] % 4
    out = [0] * 25
    for y in range(5):
        for x in range(5):
            v = _px[y * 5 + x]
            if o == 0:
                nx, ny = x, y
            elif o == 1:  # 왼쪽이 위
                nx, ny = y, 4 - x
            elif o == 2:
                nx, ny = 4 - x, 4 - y
            else:
                nx, ny = 4 - y, x
            out[ny * 5 + nx] = v
    _hw.matrix(','.join(str(int(v)) for v in out))


def _stop_scroll():
    if _scroll[0] is not None:
        _scroll[0].cancel()
        _scroll[0] = None


def _show(pixels):
    _stop_scroll()
    p = list(pixels)[:25]
    for i in range(25):
        _px[i] = max(0, min(100, int(p[i]))) if i < len(p) else 0
    _push()


def _glyph(ch):
    return _FONT.get(ch.upper(), _FONT['?'])


def _lm_write(text, intensity=100, time_per_character=500):
    text = str(text)
    _stop_scroll()
    if len(text) <= 1:
        g = _glyph(text or ' ')
        for i in range(25):
            _px[i] = intensity if g[i] == '#' else 0
        _push()
        return _after(0)
    cols = [[0] * 5 for _ in range(5)]
    for ch in text:
        g = _glyph(ch)
        for x in range(5):
            cols.append([intensity if g[y * 5 + x] == '#' else 0 for y in range(5)])
        cols.append([0] * 5)
    cols += [[0] * 5 for _ in range(5)]
    step = max(10, time_per_character) / 6 / 1000

    async def roll():
        for s in range(len(cols) - 4):
            for x in range(5):
                for y in range(5):
                    _px[y * 5 + x] = cols[s + x][y]
            _push()
            await asyncio.sleep(step)

    t = asyncio.ensure_future(roll())
    _scroll[0] = t
    return t


def _lm_show_image(image):
    i = int(image) - 1
    _show(_bits(_IMG[i][1]) if 0 <= i < len(_IMG) else [0] * 25)


def _lm_set_pixel(x, y, intensity):
    if 0 <= x < 5 and 0 <= y < 5:
        _stop_scroll()
        _px[int(y) * 5 + int(x)] = max(0, min(100, int(intensity)))
        _push()


def _lm_set_orientation(top):
    _orient[0] = int(top) % 4
    _push()
    return _orient[0]


light_matrix = _mod(
    'hub.light_matrix', write=_lm_write, show=_show, show_image=_lm_show_image, set_pixel=_lm_set_pixel,
    get_pixel=lambda x, y: _px[int(y) * 5 + int(x)], clear=lambda: _show([0] * 25),
    set_orientation=_lm_set_orientation, get_orientation=lambda: _orient[0],
    ORIENTATION_UP=0, ORIENTATION_LEFT=1, ORIENTATION_DOWN=2, ORIENTATION_RIGHT=3,
    **{'IMAGE_' + n: i + 1 for i, (n, _) in enumerate(_IMG)},
)

light = _mod('hub.light', POWER=0, CONNECT=1, color=lambda which, c: _hw.light(int(which), int(c)))
button = _mod('hub.button', LEFT=1, RIGHT=2, pressed=lambda b: int(_hw.button(int(b))))

_vol = [100]


def _beep(freq=440, duration=500, volume=100):
    _hw.beep(float(freq), int(duration), int(volume * _vol[0] / 100))
    return _after(duration)


def _volume(v):
    _vol[0] = max(0, min(100, int(v)))


sound = _mod('hub.sound', beep=_beep, stop=lambda: _hw.sound_stop(), volume=_volume,
             ANY=-2, DEFAULT=-1, WAVEFORM_SINE=1, WAVEFORM_SQUARE=2, WAVEFORM_SAWTOOTH=3, WAVEFORM_TRIANGLE=4)


def _tilt():
    return tuple(int(v) for v in str(_hw.tilt()).split(','))


motion_sensor = _mod(
    'hub.motion_sensor', tilt_angles=_tilt, reset_yaw=lambda angle=0: _hw.reset_yaw(int(angle)),
    up_face=lambda: int(_hw.up_face()), gesture=lambda: int(_hw.gesture()),
    acceleration=lambda raw_unfiltered=False: (0, 0, 1000), angular_velocity=lambda raw_unfiltered=False: (0, 0, 0),
    stable=lambda: True, tap_count=lambda: int(_hw.tap_count()), reset_tap_count=lambda: _hw.reset_tap_count(),
    quaternion=lambda: (1.0, 0.0, 0.0, 0.0), set_yaw_face=lambda up: True, get_yaw_face=lambda: 0,
    TAPPED=0, DOUBLE_TAPPED=1, SHAKEN=2, FALLING=3, UNKNOWN=-1,
    TOP=0, FRONT=1, RIGHT=2, BOTTOM=3, BACK=4, LEFT=5,
)
port = _mod('hub.port', A=0, B=1, C=2, D=3, E=4, F=5)

hub = _mod(
    'hub', light_matrix=light_matrix, light=light, button=button, sound=sound, motion_sensor=motion_sensor, port=port,
    device_uuid=lambda: 'VIRTUAL-HUB', hardware_id=lambda: 'VIRTUAL', temperature=lambda: 250,
    power_off=lambda: _cancel_all(),
)

# ---------- 모터 ----------
_M = dict(COAST=0, BRAKE=1, HOLD=2, CONTINUE=3, SMART_COAST=4, SMART_BRAKE=5,
          CLOCKWISE=0, COUNTERCLOCKWISE=1, SHORTEST_PATH=2, LONGEST_PATH=3,
          READY=0, RUNNING=1, STALLED=2, CANCELLED=3, ERROR=4, DISCONNECTED=5)


def _mdone(*ps):
    return lambda: all(_hw.mdone(p) for p in ps)


def _m_run(p, velocity, *, acceleration=1000):
    _hw.mrun(_port(p), int(velocity))


def _m_deg(p, degrees, velocity, *, stop=1, acceleration=1000, deceleration=1000):
    p = _port(p)
    _hw.mdeg(p, int(degrees), int(velocity))
    return _Wait(_mdone(p))


def _m_time(p, duration, velocity, *, stop=1, acceleration=1000, deceleration=1000):
    p = _port(p)
    _hw.mtime(p, int(duration), int(velocity))
    return _Wait(_mdone(p))


def _m_abs(p, position, velocity, *, direction=2, stop=1, acceleration=1000, deceleration=1000):
    p = _port(p)
    _hw.mabs(p, int(position), int(velocity), int(direction))
    return _Wait(_mdone(p))


def _m_rel(p, position, velocity, *, stop=1, acceleration=1000, deceleration=1000):
    p = _port(p)
    _hw.mrel(p, int(position), int(velocity))
    return _Wait(_mdone(p))


motor = _mod(
    'motor', run=_m_run, run_for_degrees=_m_deg, run_for_time=_m_time, run_to_absolute_position=_m_abs,
    run_to_relative_position=_m_rel, stop=lambda p, *, stop=1: _hw.mstop(_port(p)),
    absolute_position=lambda p: int(_hw.mget(_port(p), 'abs')), relative_position=lambda p: int(_hw.mget(_port(p), 'rel')),
    reset_relative_position=lambda p, position: _hw.mset_rel(_port(p), int(position)),
    velocity=lambda p: int(_hw.mget(_port(p), 'vel')),
    set_duty_cycle=lambda p, pwm: _hw.mduty(_port(p), int(pwm)), get_duty_cycle=lambda p: int(_hw.mget(_port(p), 'duty')),
    **_M,
)

# ---------- 모터 짝 ----------
_pairs = {}


def _pair_of(n):
    if n not in _pairs:
        raise RuntimeError('motor_pair: pair() first')
    return _pairs[n]


def _steer(steering, v):
    s = max(-100, min(100, int(steering)))
    inner = v * (1 - abs(s) / 50)
    return (v, inner) if s >= 0 else (inner, v)


def _mp_tank(n, lv, rv):
    a, b = _pair_of(n)
    _hw.mrun(a, -int(lv))
    _hw.mrun(b, int(rv))


def _mp_tank_deg(n, degrees, lv, rv, **kw):
    a, b = _pair_of(n)
    top = max(abs(lv), abs(rv)) or 1
    _hw.mdeg(a, int(-degrees * abs(lv) / top), int(lv) if lv else 0)
    _hw.mdeg(b, int(degrees * abs(rv) / top), int(rv) if rv else 0)
    return _Wait(_mdone(a, b))


def _mp_tank_time(n, duration, lv, rv, **kw):
    a, b = _pair_of(n)
    _hw.mtime(a, int(duration), -int(lv))
    _hw.mtime(b, int(duration), int(rv))
    return _Wait(_mdone(a, b))


def _mp_move(n, steering, *, velocity=360, acceleration=1000):
    lv, rv = _steer(steering, velocity)
    _mp_tank(n, lv, rv)


def _mp_move_deg(n, degrees, steering, *, velocity=360, stop=1, acceleration=1000, deceleration=1000):
    lv, rv = _steer(steering, velocity)
    return _mp_tank_deg(n, degrees, lv, rv)


def _mp_move_time(n, duration, steering, *, velocity=360, stop=1, acceleration=1000, deceleration=1000):
    lv, rv = _steer(steering, velocity)
    return _mp_tank_time(n, duration, lv, rv)


def _mp_pair(n, left, right):
    _pairs[n] = (_port(left), _port(right))
    _hw.mensure(_pairs[n][0])
    _hw.mensure(_pairs[n][1])


def _mp_stop(n, *, stop=1):
    for p in _pair_of(n):
        _hw.mstop(p)


motor_pair = _mod(
    'motor_pair', PAIR_1=0, PAIR_2=1, PAIR_3=2, pair=_mp_pair, unpair=lambda n: _pairs.pop(n, None),
    move=_mp_move, move_for_degrees=_mp_move_deg, move_for_time=_mp_move_time,
    move_tank=lambda n, l, r, *, acceleration=1000: _mp_tank(n, l, r),
    move_tank_for_degrees=lambda n, d, l, r, **kw: _mp_tank_deg(n, d, l, r),
    move_tank_for_time=lambda n, t, l, r, **kw: _mp_tank_time(n, t, l, r),
    stop=_mp_stop, **_M,
)

# ---------- 센서 ----------
color = _mod('color', BLACK=0, MAGENTA=1, PURPLE=2, BLUE=3, AZURE=4, TURQUOISE=5, GREEN=6, YELLOW=7, ORANGE=8, RED=9, WHITE=10, UNKNOWN=-1)
color_sensor = _mod(
    'color_sensor', color=lambda p: int(_hw.scolor(_port(p))), reflection=lambda p: int(_hw.srefl(_port(p))),
    rgbi=lambda p: tuple(int(v) for v in str(_hw.srgbi(_port(p))).split(',')),
)
_eyes = {}
distance_sensor = _mod(
    'distance_sensor', distance=lambda p: int(_hw.sdist(_port(p))),
    show=lambda p, pixels: _eyes.__setitem__(_port(p), list(pixels)[:4]),
    set_pixel=lambda p, x, y, intensity: None, get_pixel=lambda p, x, y: 0, clear=lambda p: _eyes.pop(_port(p), None),
)
force_sensor = _mod(
    'force_sensor', force=lambda p: int(_hw.sforce(_port(p))), pressed=lambda p: int(_hw.sforce(_port(p))) > 0,
    raw=lambda p: int(_hw.sforce(_port(p))) * 10,
)
color_matrix = _mod('color_matrix', show=lambda p, pixels: None, set_pixel=lambda p, x, y, pixel: None,
                    get_pixel=lambda p, x, y: (0, 0), clear=lambda p: None)
device = _mod('device', id=lambda p: int(_hw.dev_id(_port(p))), data=lambda p: (), ready=lambda p: True,
              set_duty_cycle=lambda p, d: _hw.mduty(_port(p), int(d)), get_duty_cycle=lambda p: int(_hw.mget(_port(p), 'duty')))

# ---------- 허브끼리 통신 (cobricks · 예전 이름 codebrix) — 같은 화면의 다른 가상 허브와 ----------
_cb = {'peer': '', 'last_rx': -99999}
_CB_ME = '00:00:00:00:00:%02X' % (id(_cb) % 256)


def _cb_check():
    v = _hw.crecv()
    if v is None:
        return None
    _cb['last_rx'] = _ms()
    return str(v)


async def _cb_receive():
    while True:
        v = _cb_check()
        if v is not None:
            return v
        await asyncio.sleep(0.05)


async def _cb_send(text):
    left = 5000 - (_ms() - _cb['last_rx'])
    if left > 0:                       # 진짜 허브처럼 받은 뒤 5초 쉬고 보냄
        await asyncio.sleep(left / 1000)
    now = _ms()
    await asyncio.sleep(0.05 if now - _cb.get('last_tx', -99999) < 3000 else 0.6)   # 이어진 연결이면 빠르게
    _cb['last_tx'] = _ms()
    i = _hw.csend(str(text))
    while True:
        n = _hw.cack(i)
        if n >= 0:
            break
        await asyncio.sleep(0.02)
    if not n:
        print('연결 실패 — 상대 블루투스가 켜져(깜박여) 있나요?')
    return n > 0


cobricks = _mod('cobricks', send=_cb_send, receive=_cb_receive, check=_cb_check, hang_up=lambda: None, keep_link=lambda on=True: None,
                set_peer=lambda a: _cb.__setitem__('peer', str(a).strip().upper()),
                my_address=lambda: _CB_ME, peer=lambda: _cb['peer'])
sys.modules['codebrix'] = cobricks   # 예전 이름
