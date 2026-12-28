# ev3_openmv.py — OpenMV 카메라를 LEGO MINDSTORMS EV3 센서처럼 쓰게 하는 프로그램
# (STARLAB CoBricks · https://scieninstarlab.github.io/starlab-ev3/cameras/)
#
# OpenMV IDE 에서 이 파일을 열고  Tools › Save open script to OpenMV Cam (as main.py)  로 넣으세요.
# 그러면 전원을 켤 때마다 저절로 돌아요. EV3 브릭 펌웨어는 바꾸지 않아요.
#
# 선 잇기(EV3 센서 포트 ↔ OpenMV):
#   EV3 5번 핀(브릭 TX) → OpenMV P5 (UART3 RX)
#   EV3 6번 핀(브릭 RX) ← OpenMV P4 (UART3 TX)
#   EV3 3번 핀(GND)     — OpenMV GND
#   OpenMV 전원은 USB 보조배터리 등으로 따로 넣으세요(EV3 포트 전원은 약해요).
#
# EV3 쪽(웹앱 파이썬)에서 읽는 값 — 모드마다 16비트 정수:
#   모드 0 BLOB : 개수, x, y, 너비, 높이      (가장 큰 COLOR 물체, 320 × 240)
#   모드 1 LINE : 찾음, 각도(−90 ~ 90), 위치(−160 ~ 160)
#   모드 2 TAG  : 번호(없으면 −1), x, y, 각도  (AprilTag tag36h11)
#   모드 3 USER : my_values( ) 가 돌려준 8개
#   모드 4 VICT : 레스큐 메이즈 피해자 — 찾음, 종류(1 스마일 · 2 동심원), 상태(2 다침 · 1 안정 · 0 다치지 않음), x
#
# EV3 UART 센서 약속은 LEGO 가 공개한 EV3 펌웨어 소스(lms2012 d_uart)의 설명을 따라 새로 짰어요.

import sensor, image, time, struct, math
from pyb import UART, LED

# ── 바꿔 쓰는 곳 ─────────────────────────────
# 찾을 색 (LAB 범위) — OpenMV IDE › Tools › Machine Vision › Threshold Editor 로 고르세요. 처음 값은 빨강.
COLOR = (30, 100, 15, 127, 15, 127)
# 바닥의 검은 선
LINE = (0, 30, -128, 127, -128, 127)
TYPE = 92          # EV3 장치 번호(50 ~ 99 = 다른 회사 센서)
SPEED = 57600      # 데이터 속도

def my_values(img):
    # cam.read() 로 받을 숫자 8개(−32768 ~ 32767) — 여기를 마음대로 바꾸세요.
    return [0, 0, 0, 0, 0, 0, 0, 0]
# ─────────────────────────────────────────────

MODES = [  # 이름, 값 개수
    ("OMV-BLOB", 5),
    ("OMV-LINE", 3),
    ("OMV-TAG", 4),
    ("OMV-USER", 8),
    ("OMV-VICT", 4),
]

def chk(b):
    c = 0xFF
    for x in b:
        c ^= x
    return bytes(b) + bytes([c])

def size_bits(n):
    # 내용 길이 1 · 2 · 4 · 8 · 16 · 32 → 0 ~ 5
    return {1: 0, 2: 1, 4: 2, 8: 3, 16: 4, 32: 5}[n]

def pad(b):
    n = 1
    while n < len(b):
        n *= 2
    return b + bytes(n - len(b))

def info(mode, cmd, body):
    body = pad(body)
    return chk([0x80 | (size_bits(len(body)) << 3) | mode, cmd] + list(body))

def hello(uart):
    # 2400 bps 로 TYPE · MODES · SPEED, 모드마다(높은 번호부터) NAME · RAW · PCT · SI · FORMAT, 끝에 ACK
    uart.init(2400, bits=8, parity=None, stop=1)
    out = [chk([0x40, TYPE]),
           chk([0x49, len(MODES) - 1, len(MODES) - 1]),
           chk([0x52] + list(struct.pack("<I", SPEED)))]
    for m in range(len(MODES) - 1, -1, -1):
        name, n = MODES[m]
        out.append(info(m, 0x00, name.encode()))
        span = struct.pack("<ff", 0.0, 1000.0)
        out.append(info(m, 0x01, span))  # RAW
        out.append(info(m, 0x02, struct.pack("<ff", 0.0, 100.0)))  # PCT
        out.append(info(m, 0x03, span))  # SI (= RAW 그대로)
        out.append(chk([0x90 | m, 0x80, n, 1, 5, 0]))  # FORMAT: n × DATA16, 5칸, 소수 0
    for b in out:
        uart.write(b)
        time.sleep_ms(10)
    uart.write(b"\x04")  # ACK
    # 브릭이 ACK 로 답하면 빠른 속도로
    t = time.ticks_ms()
    while time.ticks_diff(time.ticks_ms(), t) < 2000:
        if uart.any() and uart.readchar() == 0x04:
            time.sleep_ms(10)
            uart.init(SPEED, bits=8, parity=None, stop=1)
            return True
    return False

def data(mode, values):
    body = b"".join(struct.pack("<h", max(-32768, min(32767, int(v)))) for v in values)
    body = pad(body)
    return chk([0xC0 | (size_bits(len(body)) << 3) | mode] + list(body))

def blob(img):
    bs = img.find_blobs([COLOR], pixels_threshold=60, area_threshold=60, merge=True)
    if not bs:
        return [0, 0, 0, 0, 0]
    b = max(bs, key=lambda x: x.pixels())
    return [len(bs), b.cx(), b.cy(), b.w(), b.h()]

def line(img):
    r = img.get_regression([LINE], robust=True)
    if not r or r.magnitude() < 8:
        return [0, 0, 0]
    a = r.theta()  # 0 ~ 179, 0 = 세로
    a = a - 180 if a > 90 else a
    x = (r.x1() + r.x2()) // 2 - img.width() // 2
    return [1, -a, x]

def tag(img):
    # AprilTag 는 작은 그림에서만 찾을 수 있어 반으로 줄여 찾고 자리는 두 배로
    small = img.to_grayscale(copy=True).scale(x_scale=0.5, y_scale=0.5)
    ts = small.find_apriltags()
    if not ts:
        return [-1, 0, 0, 0]
    t = max(ts, key=lambda x: x.w() * x.h())
    return [t.id(), t.cx() * 2, t.cy() * 2, int(math.degrees(t.rotation()))]

# ── 레스큐 메이즈 피해자(모드 4) ─────────────────
# 출발점이 되는 간단한 방법이에요 — 경기장 조명에서 VICTIM_* 값을 꼭 맞춰 보세요.
VICTIM_R = (8, 70)      # 찾을 원의 반지름(픽셀)
VICTIM_EDGE = 2500      # find_circles 문턱(낮을수록 많이 찾음)

def ring_value(rgb):
    # 고리 한 칸의 색 → 값(검정 −2 · 빨강 −1 · 노랑 0 · 초록 1 · 파랑 2), 흰 바탕이면 None
    l, a, b = image.rgb_to_lab(rgb)
    if l < 30:
        return -2
    if l > 80 and abs(a) < 12 and abs(b) < 12:
        return None
    if b > 40 and a < 25:
        return 0
    if a > 30:
        return -1
    if a < -20:
        return 1
    if b < -20:
        return 2
    return None

def victim(img):
    cs = img.find_circles(threshold=VICTIM_EDGE, x_margin=10, y_margin=10, r_margin=10,
                          r_min=VICTIM_R[0], r_max=VICTIM_R[1], r_step=2)
    if not cs:
        return [0, 0, 0, 0]
    c = max(cs, key=lambda q: q.r())
    cx, cy, r = c.x(), c.y(), c.r()
    # 동심원 — 가운데에서 바깥으로 고리 5개의 색을 읽어 더함
    vals = []
    for k in range(5):
        x = min(img.width() - 1, cx + int(r * (k + 0.5) / 5))
        vals.append(ring_value(img.get_pixel(x, cy)))
    if all(v is not None for v in vals) and any(v != -2 for v in vals):
        s = sum(vals)
        return [1, 2, max(0, min(2, s)), cx]
    # 스마일 — 입(아래쪽 어두운 점들)의 가운데가 양 끝보다 아래면 웃음, 위면 슬픔, 비슷하면 무표정
    mid, ends = [], []
    for x in range(cx - int(r * 0.6), cx + int(r * 0.6) + 1, 2):
        for y in range(cy + int(r * 0.15), min(img.height() - 1, cy + int(r * 0.8))):
            if 0 <= x < img.width() and image.rgb_to_lab(img.get_pixel(x, y))[0] < 35:
                (mid if abs(x - cx) < r * 0.2 else ends).append(y)
                break
    if not mid or not ends:
        return [1, 1, 1, cx]
    d = sum(mid) / len(mid) - sum(ends) / len(ends)
    state = 0 if d > r * 0.08 else (2 if d < -r * 0.08 else 1)
    return [1, 1, state, cx]

def main():
    sensor.reset()
    sensor.set_pixformat(sensor.RGB565)
    sensor.set_framesize(sensor.QVGA)
    sensor.skip_frames(time=1500)
    sensor.set_auto_gain(False)
    sensor.set_auto_whitebal(False)
    uart = UART(3, 2400)
    red, green = LED(1), LED(2)
    while True:
        red.on()
        green.off()
        if not hello(uart):
            continue
        red.off()
        green.on()
        mode = 0
        last = time.ticks_ms()
        while True:
            img = sensor.snapshot()
            vals = [blob, line, tag, my_values, victim][mode](img)
            uart.write(data(mode, vals))
            # 브릭이 보내는 것: NACK(살아 있니?) · SELECT(모드 바꾸기)
            while uart.any():
                c = uart.readchar()
                last = time.ticks_ms()
                if c == 0x43:
                    m = uart.readchar()
                    uart.readchar()
                    if 0 <= m < len(MODES):
                        mode = m
            if time.ticks_diff(time.ticks_ms(), last) > 1000:
                break  # 브릭이 사라짐 → 처음부터 다시 인사

main()
