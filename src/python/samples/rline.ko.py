# mat: rline
# 로보컵 주니어 레스큐 라인 (1 ~ 3단계) — Pixy2 카메라로 선을 따라가요. 위의 '🤖 매트에서 실행' 을 눌러 보세요
# Pixy2 의 선 추적 모드가 앞쪽 바닥에서 선을 찾아 '벡터' 를 알려 줘요. 벡터 머리(x)가 가운데(64)에 오도록 돌며 가면
# 곡선 · 직각 · 끊긴 선을 따라가요. 바닥의 컬러 센서 둘은 교차로 앞의 초록 표시 · 가로선 · 도착 타일의 빨간 띠를 봐요.
# 초록을 본 바로 뒤 가로선에서 그쪽으로 꺾고, 양쪽 모두면 막다른 길이라 되돌아가요.
# 앞의 초음파 센서가 6 cm 안에 장애물을 보면 오른쪽으로 돌아서서 장애물 둘레를 왼쪽으로 돌다가 선을 만나면 돌아와요.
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
import math

ev3 = EV3Brick()
robot = DriveBase(Motor(Port.B), Motor(Port.C), wheel_diameter=56, axle_track=120)
grip = Motor(Port.A)
lift = Motor(Port.D)   # 집게 팔(+ 로 올림 · 130° 바구니 위 · 180° 바구니 쏟기)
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
tx = 0
ty = 0
nx = 0
ny = 0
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


def store():
    # 잡은 공을 팔로 들어 올려 로봇 위 바구니에 담고 팔을 내림
    lift.run_angle(300, 130)
    grip.run_angle(300, -90)
    lift.run_angle(300, -130)


def approach(sig, dist):
    # Pixy 로 대피 지점 가운데를 보며 거리(mm)까지 다가감 — 처음엔 멀리서, 다시 찾아 가까이
    for i in range(600):
        if eyes.distance() < dist:
            break
        count, x, y, w, h = pixy.signature(sig)
        turn = 0
        if count > 0:
            turn = (x - 128) * 0.6
        robot.drive(90, turn)
        wait(20)
    robot.stop()


def dump(sig):
    # 대피 지점을 찾아 빗변 벽 앞까지 간 뒤 돌아서서, 뒤로 벽에 닿을 때까지 가고
    # 팔을 끝까지(180°) 올려 바구니를 뒤로 기울여 쏟음
    for tries in range(5):
        if find(sig, False):
            approach(sig, 450)
            find(sig, False)
            approach(sig, 220)
            d = min(eyes.distance(), 400)
            # 뒤로 대피 지점 가운데를 향해 감 — 벽에 비스듬히 닿아도 밀면 판판하게 붙음
            robot.turn(180)
            # 벽에 닿으면 더 가지 못함 — 조금 넉넉하게
            robot.straight(-(d + 120))
            lift.run_angle(300, 180)
            wait(300)
            lift.run_angle(300, -180)
            robot.straight(150)
            return True
        robot.straight(200)
    return False


def move(mm):
    # 정한 거리만큼 감 — 0.5초에 1 cm 도 못 가면(벽 · 문틀에 걸림) 멈추고 False (robot.straight 는 걸리면 끝나지 않음)
    start = robot.distance()
    last = start
    speed = 150
    if mm < 0:
        speed = -150
    for i in range(1000):
        if abs(robot.distance() - start) >= abs(mm):
            break
        if mm > 0 and eyes.distance() < 60:
            # 바로 앞이 벽 — 더 가지 않음
            robot.stop()
            return False
        if i % 25 == 24:
            if abs(robot.distance() - last) < 10:
                robot.stop()
                return False
            last = robot.distance()
        robot.drive(speed, 0)
        wait(20)
    robot.stop()
    return True


def spin(deg):
    # 제자리에서 돎 — 0.5초에 2° 도 못 돌면(벽 · 문틀에 걸림) 멈추고 False (robot.turn 은 걸리면 끝나지 않음)
    start = robot.angle()
    last = start
    for i in range(1000):
        left_deg = abs(deg) - abs(robot.angle() - start)
        if left_deg <= 0:
            break
        if i % 25 == 24:
            if abs(robot.angle() - last) < 2:
                robot.stop()
                return False
            last = robot.angle()
        rate = min(90, max(20, left_deg * 3))
        if deg < 0:
            rate = -rate
        robot.drive(0, rate)
        wait(20)
    robot.stop()
    return True


def go_toward_exit(near):
    # 출구 띠 쪽으로 감 — 컬러 센서가 검정을 보면 True, near > 0 이면 Pixy 의 y 가 near 가 되면 멈춤, 잠깐 동안 1 cm 도 못 가면(걸림) False
    last = robot.distance()
    for i in range(2000):
        if left.reflection() < DARK or right.reflection() < DARK:
            robot.stop()
            return True
        # 마지막 접근(near 0)은 컬러 센서만 자주 봄 — 띠가 2.5 cm 라 Pixy · 초음파를 매번 읽으면 그사이 지나침
        if near == 0 and i % 5 != 0:
            robot.drive(50, 0)
            wait(5)
            continue
        # 바로 앞이 벽(문틀) — 출구는 초음파가 문 너머 멀리 봄
        if eyes.distance() < 100:
            robot.stop()
            return False
        count = 0
        if near > 0:
            count, x, y, w, h = pixy.signature(2)
        if near > 0 and count > 0 and y >= near:
            robot.stop()
            return False
        if i % 50 == 0 and i > 0:
            if robot.distance() - last < 10:
                robot.stop()
                return False
            last = robot.distance()
        turn = 0
        if near > 0 and count > 0 and shape_ok(2, w, h, True):
            turn = (x - 128) * 0.6
        speed = 100
        if near == 0:
            # 마지막 접근은 천천히 — 띠가 2.5 cm 라 빠르면 센서가 못 보고 지나침
            speed = 50
        robot.drive(speed, turn)
        wait(20)
    robot.stop()
    return False


def door_scan():
    # 초음파로 왼쪽 80° ~ 오른쪽 80° 를 5° 씩 재어 문(2 m 넘게 열린 틈)을 찾음 — 틈 양쪽 끝이 문틀.
    # 찾으면 문 앞 25 cm 자리(tx, ty)와 문을 빠져나가는 방향(nx, ny)을 로봇 기준(앞 x · 오른쪽 y, mm)으로
    global tx, ty, nx, ny
    far = []
    spin(-80)
    for i in range(33):
        far.append(eyes.distance())
        spin(5)
    spin(-85)
    if far[16] < 2000:
        return False
    lo = 16
    while lo > 0 and far[lo - 1] >= 2000:
        lo = lo - 1
    hi = 16
    while hi < 32 and far[hi + 1] >= 2000:
        hi = hi + 1
    if lo == 0 or hi == 32:
        return False
    # 문틀 — 열린 칸 바로 바깥(초음파는 ±8° 로 퍼지므로 그만큼 넓힘)
    a1 = math.radians(-80 + 5 * lo - 8)
    a2 = math.radians(-80 + 5 * hi + 8)
    x1 = far[lo - 1] * math.cos(a1)
    y1 = far[lo - 1] * math.sin(a1)
    x2 = far[hi + 1] * math.cos(a2)
    y2 = far[hi + 1] * math.sin(a2)
    # 두 문틀을 잇는 벽 방향과, 그에 직각인 바깥쪽
    ux = x2 - x1
    uy = y2 - y1
    n = math.sqrt(ux * ux + uy * uy)
    if n < 100:
        return False
    nx = -uy / n
    ny = ux / n
    mx = (x1 + x2) / 2
    my = (y1 + y2) / 2
    if nx * mx + ny * my < 0:
        nx = -nx
        ny = -ny
    # 문 가운데에서 안쪽으로 25 cm
    tx = mx - nx * 250
    ty = my - ny * 250
    return True


def rescue():
    # 구조 구역 — 안으로 조금 들어가 살아 있는 조난자 둘을 바구니에 담아 초록에 쏟고, 죽은 조난자는 빨강에, 그리고 출구
    lift.run_angle(300, -90)   # 팔을 내림
    robot.straight(220)
    for n in range(2):
        if fetch(1):
            store()
    dump(3)
    if fetch(2):
        store()
        dump(4)
    # 출구 띠(신호 2, 넓음)를 찾아 그쪽으로 18 cm 쯤까지 다가감
    for tries in range(20):
        if not find(2, True):
            move(250)
            continue
        count, x, y, w, h = pixy.signature(2)
        if count > 0 and y > 150:
            # 너무 가까우면 물러나 다시 봄
            move(-150)
            continue
        # 바로 들이대면 비스듬히 가다 문틀에 걸리기 쉬움 — 가까이 가서 문을 살펴봄
        go_toward_exit(150)
        if door_scan():
            # 문 앞 25 cm 로 가서 문과 직각으로 섬
            ang = math.degrees(math.atan2(ty, tx))
            spin(ang)
            move(math.sqrt(tx * tx + ty * ty))
            turn = math.degrees(math.atan2(ny, nx)) - ang
            if turn > 180:
                turn = turn - 360
            if turn < -180:
                turn = turn + 360
            spin(turn)
        a_door = robot.angle()   # 문과 직각으로 다가가던 방향 — 문틀에 걸리면 이 방향으로 되돌려 다시
        if go_toward_exit(0):
            # 한쪽 센서만 검정 — 다른 쪽도 띠에 닿게 그쪽으로 돌며 조금씩(띠와 직각 = 출구를 봄), 30° 까지만(문 너머 선을 띠로 잘못 본 경우)
            a0 = robot.angle()
            for i in range(200):
                bl = left.reflection() < DARK
                br = right.reflection() < DARK
                if bl and br:
                    break
                if abs(robot.angle() - a0) > 30:
                    break
                if bl:
                    robot.drive(30, -40)
                else:
                    robot.drive(30, 40)
                wait(10)
            robot.stop()
            lift.run_angle(300, 90)   # 팔을 다시 세움
            # 출구를 지나 선 위로 — 바로 굽는 선도 놓치지 않게 카메라의 선이 가운데에 오게 맞춘 뒤 선 따라가기
            for k in range(3):
                if move(100):
                    break
                # 문틀에 걸리면(robot.straight 는 끝나지 않음) 조금 물러나 다시
                move(-80)
                spin(a_door - robot.angle())
            a1 = robot.angle()
            for i in range(150):
                x, code, branches, back = pixy.line()
                if x < 0 or abs(x - 64) < 6 or abs(robot.angle() - a1) > 45:
                    break
                robot.drive(0, (x - 64) * 2)
                wait(10)
            robot.stop()
            return
        # 문틀에 걸림 — 물러나 옆으로 비켜 다시
        move(-200)
        if tries % 2 == 0:
            spin(90)
        else:
            spin(-90)
        move(200)
    # 출구를 못 찾음 — 팔을 세우고 선 따라가기로
    lift.run_angle(300, 90)


# 선을 따라갈 때는 집게 팔을 세워 둠 — 집게가 벽 · 장애물에 걸리지 않게(구조 구역에서만 내림)
lift.run_angle(300, 90)

zone_out = -1000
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
        zone_out = crossed
        last_x = 64
        continue
    # 구조 구역에서 막 나온 15 cm 안은 출구 문틀이 초음파에 보여도 장애물이 아님
    if eyes.distance() < 60 and robot.distance() - zone_out > 150:
        # 장애물 — 오른쪽으로 돌아서서 둘레를 왼쪽으로 돌아 선을 찾고, 선 방향으로
        robot.stop()
        # 막 꺾은 뒤라 비스듬할 수 있으니, 장애물 앞에 보이는 선이 가운데(64)에 오게 제자리에서 맞춤
        for i in range(60):
            x, code, branches, back = pixy.line()
            if x < 0 or abs(x - 64) < 3:
                break
            robot.drive(0, (x - 64) * 3)
            wait(20)
        robot.stop()
        # 장애물 가운데까지 거리 = 초음파 값 + 14 cm(로봇 가운데에서 센서까지 9 cm + 벽돌 반 5 cm)
        r = eyes.distance() + 140
        # 오른쪽으로 돌아선 뒤 그 거리를 반지름으로 장애물 둘레를 왼쪽으로 돌아요(옆으로 비키지 않아 옆 타일로 안 넘어감).
        # 컬러 센서가 선을 보면 멈춤 — 장애물 타일은 늘 곧은 선이라, 다음 선이 곧든 이쪽 · 저쪽으로 굽든 만나요
        spin(90)
        a0 = robot.angle()
        d0 = robot.distance()
        for i in range(3000):
            turned = a0 - robot.angle()
            if turned > 30 and (left.reflection() < DARK or right.reflection() < DARK):
                break
            if turned > 240:
                break
            if i % 50 == 49:
            # 0.5초에 1 cm 도 못 가면(벽 · 문틀에 걸림) 그만
                if abs(robot.distance() - d0) < 10:
                    break
                d0 = robot.distance()
            robot.drive(100, -5730 // r)
            wait(10)
        robot.stop()
        # 컬러 센서가 선 위 — 바퀴 축이 선 가까이 오게 6 cm 더 간 뒤 오른쪽으로 90°: 장애물 반대쪽(선이 이어지는 쪽)을 봐요.
        # 그 자리에서 카메라의 선이 가운데에 오게 맞춤(선이 안 보이면 왼쪽으로 — 왼쪽으로 돌았으니 선은 대개 그쪽으로 이어져요)
        move(60)
        spin(90)
        for i in range(200):
            x, code, branches, back = pixy.line()
            if x >= 0 and abs(x - 64) < 6:
                break
            if x >= 0:
                robot.drive(0, (x - 64) * 2)
            else:
                robot.drive(0, -60)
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
