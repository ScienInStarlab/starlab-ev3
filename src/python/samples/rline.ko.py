# mat: rline
# 로보컵 주니어 레스큐 라인 (1 ~ 3단계) — Pixy2 카메라로 선을 따라가요. 위의 '🤖 매트에서 실행' 을 눌러 보세요
# Pixy2 의 선 추적 모드가 앞쪽 바닥에서 선을 찾아 '벡터' 를 알려 줘요. 벡터 머리(x)가 가운데(64)에 오도록 돌며 가면
# 곡선 · 직각 · 끊긴 선을 따라가요. 바닥의 컬러 센서 둘은 교차로 앞의 초록 표시 · 가로선 · 도착 타일의 빨간 띠를 봐요.
# 초록을 본 바로 뒤 가로선에서 그쪽으로 꺾고, 양쪽 모두면 막다른 길이라 되돌아가요.
# 앞의 초음파 센서가 6 cm 안에 장애물을 보면 오른쪽으로 비켜 돌아간 뒤 선으로 돌아와요.
# 경사로 · 시소 · 과속방지턱 · 잔해는 선만 잘 따라가면 지나가요.
# 3단계: 입구의 은색 띠(반사광이 흰 바닥보다 높음)를 보면 구조 구역 — Pixy2 의 물체 신호로 공을 찾아 집게로 잡고
# 살아 있는 조난자(은색, 신호 1) 둘은 초록 대피 지점(신호 3)에, 죽은 조난자(검정, 신호 2)는 빨간 대피 지점(신호 4)에 놓은 뒤
# 출구의 검은 띠(신호 2, 납작하고 넓음)로 나가 다시 선을 따라가요.
# 꽂는 곳: 모터 B · C 바퀴 · A 집게, 센서 1 Pixy2(레고판, 선 추적 · 물체 신호), 2 왼쪽 컬러 · 3 오른쪽 컬러, 4 초음파(앞)
from pybricks.hubs import EV3Brick
from pybricks.ev3devices import Motor, ColorSensor, UltrasonicSensor
from pybricks.iodevices import Pixy2
from pybricks.parameters import Port, Color
from pybricks.robotics import DriveBase
from pybricks.tools import wait

ev3 = EV3Brick()
robot = DriveBase(Motor(Port.B), Motor(Port.C), wheel_diameter=56, axle_track=120)
grip = Motor(Port.A)
pixy = Pixy2(Port.S1)
left = ColorSensor(Port.S2)
right = ColorSensor(Port.S3)
eyes = UltrasonicSensor(Port.S4)

SPEED = 100     # 앞으로 mm/s
GAIN = 1.6      # 벡터가 가운데에서 1 벗어날 때 도는 빠르기(도/s)
DARK = 30
# 초록을 본 자리(지나온 거리, mm) — 가로선(두 센서 모두 검정)이 6 cm 안에 나오면 그 표시를 따름
green_l = -1000
green_r = -1000
crossed = -1000 # 마지막으로 가로선을 지난 자리
last_x = 64     # 마지막으로 본 벡터 머리 x
SILVER = 80     # 은색 띠의 반사광(흰 바닥은 65 쯤)


def shape_ok(sig, w, h, wide):
    # 신호 2(검정)는 공과 출구 띠가 같은 색 — 공은 둥글고(w ≈ h) 띠는 납작하고 넓음(wide)
    if sig == 2:
        return (w > h * 2) == wide
    return True


def find(sig, wide):
    # 제자리에서 15° 씩 돌며 찾고, 보이면 그쪽을 봄 — 한 바퀴 넘게 못 찾으면 False
    for i in range(26):
        count, x, y, w, h = pixy.signature(sig)
        if count > 0 and shape_ok(sig, w, h, wide):
            robot.turn((x - 128) * 60 / 255)
            return True
        robot.turn(15)
    return False


def fetch(sig):
    # 공을 찾아 다가가 잡음 — 못 찾으면 자리를 옮겨 다시
    for tries in range(5):
        if find(sig, False):
            for i in range(400):
                count, x, y, w, h = pixy.signature(sig)
                if count == 0 or not shape_ok(sig, w, h, False):
                    break
                if y >= 188:
                    # 공이 집게 사이 — 닫으면 잡힘
                    robot.stop()
                    grip.run_angle(300, 90)
                    return True
                robot.drive(80, (x - 128) * 0.8)
                wait(20)
            robot.stop()
        else:
            robot.straight(250)
    return False


def deliver(sig):
    # 대피 지점(빗변 벽)까지 가서 집게를 열어 벽 너머로 떨어뜨림
    for tries in range(5):
        if find(sig, False):
            for i in range(600):
                if eyes.distance() < 40:
                    break
                count, x, y, w, h = pixy.signature(sig)
                turn = 0
                if count > 0:
                    turn = (x - 128) * 0.6
                robot.drive(90, turn)
                wait(20)
            robot.stop()
            grip.run_angle(300, -90)
            robot.straight(-120)
            return True
        robot.straight(200)
    grip.run_angle(300, -90)
    return False


def rescue():
    # 구조 구역 — 안으로 조금 들어가 살아 있는 조난자 둘 → 초록, 죽은 조난자 → 빨강, 그리고 출구
    robot.straight(220)
    for n in range(2):
        if fetch(1):
            deliver(3)
    if fetch(2):
        deliver(4)
    for tries in range(5):
        if find(2, True):
            # 출구 띠 쪽으로 — 컬러 센서가 검정을 볼 때까지
            for i in range(800):
                if left.reflection() < DARK or right.reflection() < DARK:
                    break
                count, x, y, w, h = pixy.signature(2)
                turn = 0
                if count > 0 and shape_ok(2, w, h, True):
                    turn = (x - 128) * 0.6
                robot.drive(100, turn)
                wait(20)
            robot.stop()
            return
        robot.straight(250)


while True:
    cl = left.color()
    cr = right.color()
    if cl == Color.RED or cr == Color.RED:
        # 도착 타일의 빨간 띠
        break
    d = robot.distance()
    bl = left.reflection() < DARK and cl != Color.GREEN
    br = right.reflection() < DARK and cr != Color.GREEN
    # 가로선 위(두 센서 모두 검정)를 지난 뒤 4 cm 안의 초록은 지나온 교차로 건너편 것이라 무시
    if d - crossed > 40:
        if cl == Color.GREEN:
            green_l = d
        if cr == Color.GREEN:
            green_r = d
    seen_l = d - green_l < 60
    seen_r = d - green_r < 60
    if bl and br and (seen_l or seen_r):
        # 초록을 본 바로 뒤의 교차로 — 바퀴 축이 교차로 가운데에 오도록 7 cm 더 간 뒤 꺾음
        if seen_l and seen_r:
            robot.turn(180)
        elif seen_l:
            robot.straight(70)
            robot.turn(-90)
        else:
            robot.straight(70)
            robot.turn(90)
        green_l = -1000
        green_r = -1000
        last_x = 64
        continue
    if bl and br:
        crossed = d
    if left.reflection() > SILVER or right.reflection() > SILVER:
        # 3단계 — 입구의 은색 띠
        rescue()
        crossed = robot.distance()
        last_x = 64
        continue
    if eyes.distance() < 60:
        # 장애물 — 오른쪽으로 비켜 지나간 뒤 왼쪽으로 돌아 선을 찾고, 원래 방향으로
        robot.stop()
        # 막 꺾은 뒤라 비스듬할 수 있으니, 장애물 앞에 보이는 선이 가운데(64)에 오게 제자리에서 맞춤
        for i in range(60):
            x, code, branches, back = pixy.line()
            if x < 0 or abs(x - 64) < 3:
                break
            robot.drive(0, (x - 64) * 3)
            wait(20)
        robot.stop()
        robot.turn(90)
        robot.straight(170)
        robot.turn(-90)
        robot.straight(330)
        robot.turn(-90)
        start = robot.distance()
        while left.reflection() > DARK and right.reflection() > DARK and robot.distance() - start < 300:
            robot.drive(80, 0)
            wait(10)
        # 컬러 센서가 선 위 — 바퀴 축이 선에 오게 8 cm 더 간 뒤 오른쪽으로, 카메라에서 선이 가운데에 올 때까지
        robot.straight(80)
        robot.turn(60)
        for i in range(150):
            x, code, branches, back = pixy.line()
            if x >= 0 and abs(x - 64) < 6:
                break
            robot.drive(0, 60)
            wait(10)
        robot.stop()
        crossed = robot.distance()
        last_x = 64
        continue
    x, code, branches, back = pixy.line()
    if x < 0:
        # 선이 안 보임 — 방금 한쪽 끝에서 놓쳤으면(직각) 그쪽으로 제자리 돌기, 아니면 끊긴 선이라 곧장
        if last_x < 24:
            robot.drive(0, -120)
        elif last_x > 104:
            robot.drive(0, 120)
        else:
            robot.drive(SPEED, 0)
    else:
        # 벡터 머리가 오른쪽(64 보다 큼)이면 오른쪽으로 — 많이 벗어날수록 천천히
        last_x = x
        err = x - 64
        robot.drive(SPEED - abs(err), err * GAIN)
    wait(10)

robot.stop()
ev3.speaker.beep()
