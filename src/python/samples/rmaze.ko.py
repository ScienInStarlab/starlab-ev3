# mat: rmaze
# 로보컵 주니어 레스큐 메이즈 — 위의 '🤖 매트에서 실행' 을 눌러 보세요
# 30 cm 타일 미로를 오른손 법칙(오른쪽 벽 따라가기)으로 한 타일씩 다녀요. 미로 · 색 타일 · 피해자는 경기마다 새로 만들어져요.
# 타일마다 오른쪽 벽을 OpenMV 카메라로 보고, 피해자가 있으면 멈춰서 불빛을 0.5초 켜고 0.5초 끄기를 5초(찾음),
# 다친 피해자에게는 구조 키트 2개, 안정된 피해자에게는 1개를 떨어뜨려요(키트 모터를 90° 돌릴 때마다 하나).
# 검정 타일은 들어가기 전에 바닥 색으로 알아채고 벽처럼 피하고, 파랑 타일에서는 5초 멈춰요.
# 오른손 법칙으로 미로를 한 바퀴 다 돌아 출발 타일에서 처음 길로 다시 나가려 하면, 불을 켠 채 5초 멈춰 탈출 보너스.
# 꽂는 곳: 모터 B · C (바퀴), A (구조 키트), 센서 1 컬러(바닥) · 2 초음파(앞) · 3 초음파(오른쪽) · 4 OpenMV(오른쪽 벽을 봄)
from pybricks.hubs import EV3Brick
from pybricks.ev3devices import Motor, ColorSensor, UltrasonicSensor
from pybricks.iodevices import OpenMV
from pybricks.parameters import Port, Color
from pybricks.robotics import DriveBase
from pybricks.tools import wait

ev3 = EV3Brick()
robot = DriveBase(Motor(Port.B), Motor(Port.C), wheel_diameter=56, axle_track=120)
robot.settings(straight_speed=300, turn_rate=220)
kit = Motor(Port.A)
eye = ColorSensor(Port.S1)
front = UltrasonicSensor(Port.S2)
side = UltrasonicSensor(Port.S3)
cam = OpenMV(Port.S4)

TILE = 300          # 한 타일(mm)
OPEN = 200          # 이보다 멀면 벽이 없음(mm)
SIDE = 95           # 타일 가운데에서 오른쪽 벽까지(mm)
STOP = 55           # 앞 벽 앞에 설 거리(mm)
DX = [0, 1, 0, -1]  # 방향 0 처음 앞 · 1 오른쪽 · 2 뒤 · 3 왼쪽
DY = [-1, 0, 1, 0]

x = 0               # 출발 타일에서 센 내 자리와 방향
y = 0
d = 0
blocked = set()     # 검정 타일 쪽 — 벽처럼 봄(자리 · 방향 번호)
found = set()       # 이미 찾은 피해자(자리 · 방향 번호)
first = -1          # 출발 타일에서 처음 나간 길


def key(dd):
    # 지금 타일과 방향 dd 를 번호 하나로
    return ((y + 20) * 40 + x + 20) * 4 + dd


def blink():
    # 찾음 — 멈춘 채 0.5초 켜고 0.5초 끄기를 5초
    for i in range(5):
        ev3.light.on(Color.RED)
        wait(500)
        ev3.light.off()
        wait(500)


def look():
    # 오른쪽 벽의 피해자 — 처음 보는 것이면 찾음 + 구조 키트
    if side.distance() > OPEN or key((d + 1) % 4) in found:
        return
    seen, kind, state, px = cam.victim()
    if not seen:
        return
    robot.stop()
    blink()
    for i in range(state):
        kit.run_angle(300, 90)
        wait(200)
    found.add(key((d + 1) % 4))


def floor():
    # 파랑 타일 — 5초 넘게 멈춤
    if eye.color() == Color.BLUE:
        robot.stop()
        wait(5500)


def forward():
    # 한 타일 앞으로 — 오른쪽 벽이 있으면 거리를 맞춰 곧게. 검정을 보면 돌아와 'black'
    robot.reset()
    while robot.distance() < TILE:
        if front.distance() < STOP:
            break
        if eye.color() == Color.BLACK:
            robot.stop()
            robot.straight(-robot.distance())
            return 'black'
        steer = 0
        r = side.distance()
        if r < OPEN:
            steer = max(-25, min(25, (r - SIDE) * 0.6))
        robot.drive(300, steer)
    robot.stop()
    # 앞에 벽이 있으면 벽에서 정해진 거리에 서서 타일 가운데로 맞춤
    f = front.distance()
    if f < OPEN:
        robot.straight(f - STOP)
    return 'ok'


def turn(k):
    # 오른쪽(+1) · 왼쪽(−1)으로 90°
    global d
    robot.turn(90 * k)
    d = (d + k) % 4


kit.reset_angle(0)
look()
while True:
    right_open = side.distance() > OPEN and key((d + 1) % 4) not in blocked
    front_open = front.distance() > OPEN and key(d) not in blocked
    if right_open:
        turn(1)
    elif not front_open:
        turn(-1)
        look()
        continue
    # 한 바퀴 다 돌아 출발 타일에서 처음 길로 다시 나가려 함 — 끝
    if key(d) == first:
        break
    if first < 0:
        first = key(d)
    if forward() == 'black':
        blocked.add(key(d))
        continue
    x += DX[d]
    y += DY[d]
    floor()
    look()

# 탈출 보너스 — 출발 타일에서 불을 켠 채 5초 멈춤
robot.stop()
ev3.light.on(Color.RED)
wait(5500)
ev3.speaker.beep()
