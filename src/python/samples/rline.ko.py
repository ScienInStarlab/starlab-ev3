# mat: rline
# 로보컵 주니어 레스큐 라인 (1 · 2단계) — Pixy2 카메라로 선을 따라가요. 위의 '🤖 매트에서 실행' 을 눌러 보세요
# Pixy2 의 선 추적 모드가 앞쪽 바닥에서 선을 찾아 '벡터' 를 알려 줘요. 벡터 머리(x)가 가운데(64)에 오도록 돌며 가면
# 곡선 · 직각 · 끊긴 선을 따라가요. 바닥의 컬러 센서 둘은 교차로 앞의 초록 표시 · 가로선 · 도착 타일의 빨간 띠를 봐요.
# 초록을 본 바로 뒤 가로선에서 그쪽으로 꺾고, 양쪽 모두면 막다른 길이라 되돌아가요.
# 앞의 초음파 센서가 6 cm 안에 장애물을 보면 오른쪽으로 비켜 돌아간 뒤 선으로 돌아와요.
# 경사로 · 시소 · 과속방지턱 · 잔해는 선만 잘 따라가면 지나가요.
# 꽂는 곳: 모터 B · C 바퀴, 센서 1 Pixy2(레고판, 선 추적), 2 왼쪽 컬러 · 3 오른쪽 컬러, 4 초음파(앞)
from pybricks.hubs import EV3Brick
from pybricks.ev3devices import Motor, ColorSensor, UltrasonicSensor
from pybricks.iodevices import Pixy2
from pybricks.parameters import Port, Color
from pybricks.robotics import DriveBase
from pybricks.tools import wait

ev3 = EV3Brick()
robot = DriveBase(Motor(Port.B), Motor(Port.C), wheel_diameter=56, axle_track=120)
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
