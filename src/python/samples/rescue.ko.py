# mat: rescue
# 로보컵 레스큐 베이직 — 위의 '🤖 매트에서 실행' 을 눌러 보세요
# 앞쪽 컬러 센서 둘로 선을 따라 방을 지나고, 마지막 방(노랑)에서 초음파로 조난자 캔을 찾아
# 집게로 잡아 초록 칸에 놓아요.
# 꽂는 곳: 모터 A 집게(+ 로 닫힘) · B · C 바퀴, 센서 2 왼쪽 컬러 · 3 오른쪽 컬러 · 4 초음파(앞)
from pybricks.hubs import EV3Brick
from pybricks.ev3devices import Motor, ColorSensor, UltrasonicSensor
from pybricks.parameters import Port, Color
from pybricks.robotics import DriveBase
from pybricks.tools import wait
import math

ev3 = EV3Brick()
grip = Motor(Port.A)
robot = DriveBase(Motor(Port.B), Motor(Port.C), wheel_diameter=56, axle_track=120)
left = ColorSensor(Port.S2)
right = ColorSensor(Port.S3)
sonar = UltrasonicSensor(Port.S4)


def dl():
    # 검은 선(빨강 표시는 막다른 길이라 빼고)
    return left.reflection() < 30 and left.color() != Color.RED


def dr():
    return right.reflection() < 30 and right.color() != Color.RED


def find_line(side):
    # 제자리에서 side 쪽(1 = 오른쪽, -1 = 왼쪽)부터, 없으면 반대쪽으로 돌며 선을 찾음
    for i in range(22):
        robot.turn(5 * side)
        if i > 3 and (dl() or dr()):
            return
    robot.turn(-110 * side)
    for i in range(22):
        robot.turn(-5 * side)
        if i > 3 and (dl() or dr()):
            return
    robot.turn(110 * side)


def long_bar():
    # 방금 지난 띠가 양옆으로 길게 이어지는지(네모 타일) — 제자리에서 왼쪽 · 오른쪽으로 50 ~ 85° 돌려 보며 검정을 찾음
    seen = 0
    for side in range(2):
        k = side * 2 - 1
        robot.turn(45 * k)
        hit = False
        for i in range(8):
            robot.turn(5 * k)
            if dl() or dr():
                hit = True
        robot.turn(-85 * k)
        if hit:
            seen += 1
    return seen == 2


def follow_line():
    # 두 센서 사이에 선을 두고 따라감 — 왼쪽이 어두우면 왼쪽으로, 오른쪽이 어두우면 오른쪽으로
    # 빨강 표시 = 막다른 길이 시작하는 곳 → 선으로 보지 않고, 어느 쪽에서 봤는지 잠깐 기억해
    # 갈림길에서 그 반대쪽을 고름(avoid: 왼쪽 −1 · 오른쪽 1)
    # 마지막 방에 들어오면 방 안 자리 X · Y · TH 를 정하고 끝남
    global X, Y, TH, H0
    avoid = 0
    ttl = 0
    while True:
        cl = left.color()
        cr = right.color()
        if cl == Color.YELLOW or cr == Color.YELLOW:
            # 검정 띠를 못 보고 노랑에 닿음 — 센서가 띠 끝(Y 2.5)
            robot.stop()
            X = 30
            Y = -6
            TH = 0
            H0 = -robot.angle()
            return
        if cl == Color.RED:
            avoid = -1
            ttl = 60
        if cr == Color.RED:
            avoid = 1
            ttl = 60
        if ttl > 0:
            ttl -= 1
        else:
            avoid = 0
        vl = left.reflection()
        vr = right.reflection()
        if cl == Color.RED:
            vl = 65
        if cr == Color.RED:
            vr = 65
        if vl < 30 and vr < 30:
            # 둘 다 검정 = 갈림길 · 모서리 · 마지막 방 입구의 띠
            # 4 cm 천천히 지나가며 두 센서가 검정을 벗어나는 자리(gl · gr, mm)를 재 둠
            d0 = robot.distance()
            gl = -1
            gr = -1
            robot.drive(60, 0)
            while robot.distance() - d0 < 40:
                if left.color() == Color.RED:
                    avoid = -1
                if right.color() == Color.RED:
                    avoid = 1
                if gl < 0 and left.color() != Color.BLACK:
                    gl = robot.distance() - d0
                if gr < 0 and right.color() != Color.BLACK:
                    gr = robot.distance() - d0
                wait(2)
            robot.stop()
            if left.color() == Color.YELLOW or right.color() == Color.YELLOW:
                # 마지막 방 입구의 띠였음. 띠 끝은 입구와 나란하므로, 두 센서(5 cm 떨어짐)가
                # 띠를 벗어난 거리 차이로 들어온 방향을 알 수 있음
                if gl < 0:
                    gl = 40
                if gr < 0:
                    gr = 40
                TH = math.degrees(math.atan2((gr - gl) / 10, 5))
                g = (gl + gr) / 20
                k = math.cos(math.radians(TH))
                m = math.sin(math.radians(TH))
                # 센서 가운데가 띠 끝(X 30, Y 2.5)에 있을 때 바퀴 축은 8 cm 뒤, 그 뒤로 (4 − g) cm 더 감
                X = 30 - 8 * m + (4 - g) * m
                Y = 2.5 - 8 * k + (4 - g) * k
                H0 = TH - robot.angle()
                return
            if avoid == 0 and 0 <= gl and 0 <= gr and abs(gl - gr) < 10 and not dl() and not dr() and long_bar():
                # 노랑이 아니라 흰색이면 네모 타일(물통 또는 언덕) — 초음파로 앞을 재서
                # 15 cm 안에 무언가 있으면 물통, 없으면 언덕이므로 곧장 넘어가 아래 띠까지
                if sonar.distance() > 150:
                    d0 = robot.distance()
                    robot.drive(100, 0)
                    while not (dl() and dr()) and robot.distance() - d0 < 400:
                        wait(5)
                    robot.straight(40)
                else:
                    # 물통 — 옆선은 가늘어 따라가기 어려우므로, 정해진 길로 돌아감
                    # (오른쪽으로 18 cm 비켜 40 cm 가서 다시 가운데로 — 아래 띠 너머의 선 위)
                    robot.turn(90)
                    robot.straight(180)
                    robot.turn(-90)
                    robot.straight(400)
                    robot.turn(-90)
                    robot.straight(180)
                    robot.turn(90)
                continue
            robot.straight(50)
            side = 1
            if avoid == 1:
                side = -1
            find_line(side)
            avoid = 0
            ttl = 0
            continue
        err = vl - vr
        speed = 120 - abs(err) * 2
        if speed < 40:
            speed = 40
        robot.drive(speed, err * 3)
        wait(5)


# 방 안 자리(cm) — 들어온 곳 가운데가 X 30, 위로 갈수록 Y 가 커짐, TH = 바라보는 방향(위 = 0, 시계 방향 +)
# 방향은 돌라고 한 값을 더하지 않고 바퀴가 실제로 돈 만큼(robot.angle())으로 — 작게 여러 번 돌면 어긋나서
X = 0
Y = 0
TH = 0
H0 = 0


def heading():
    global TH
    TH = H0 + robot.angle()
    return TH


def face(deg):
    d = (deg - TH + 540) % 360 - 180
    robot.turn(d)
    heading()


def forward(cm):
    global X, Y
    a = TH
    robot.straight(cm * 10)
    heading()
    a = math.radians((a + TH) / 2)
    X += cm * math.sin(a)
    Y += cm * math.cos(a)


def goto(x, y):
    face(math.degrees(math.atan2(x - X, y - Y)))
    forward(math.sqrt((x - X) * (x - X) + (y - Y) * (y - Y)))


def inside(r, deg, lo, hi):
    x = X + r * math.sin(math.radians(deg))
    y = Y + r * math.cos(math.radians(deg))
    return lo < x < hi and lo < y < hi


def find_can(far):
    # 한 바퀴 돌며 초음파로 재고, far cm 안에서 방 안에 있는 가장 가까운 것을 캔으로 봄
    # 경기장은 벽이 없는 개방형이라 방 밖의 것(다른 타일의 물통 · 사람 · 책상)도 잴 수 있음 — 초음파는 ±8° 쯤 퍼지므로,
    # 양옆 8° 로 놓아 봐도 방 안인 것만
    d = []
    ang = []
    for i in range(36):
        robot.turn(10)
        d.append(sonar.distance() / 10)
        ang.append(heading())
    # 캔이 아니라고 밝혀진 자리(NX · NY) 근처는 건너뜀
    best = -1
    bx = -1
    by = -1
    for i in range(36):
        r = 9 + d[i] + 2.65
        a = ang[i]
        if d[i] < far and inside(r, a, 2, 58) and inside(r, a - 8, 0, 61) and inside(r, a + 8, 0, 61):
            px = X + r * math.sin(math.radians(a))
            py = Y + r * math.cos(math.radians(a))
            seen = False
            for j in range(len(NX)):
                if abs(px - NX[j]) < 8 and abs(py - NY[j]) < 8:
                    seen = True
            if not seen and (best < 0 or d[i] < d[best]):
                best = i
                bx = px
                by = py
    return bx, by


def aim():
    # 캔 쪽을 좁게(±30°) 훑어 가장 가까운 방향을 봄 — 초음파가 퍼져서 캔은 넓은 범위에서
    # 똑같이 가깝게 재므로, 가장 가까운 값과 거의 같은 방향들의 가운데를 봄
    base = TH
    face(base - 30)
    v = []
    ang = []
    for i in range(21):
        v.append(sonar.distance())
        ang.append(heading())
        robot.turn(3)
    heading()
    near = 9999
    for i in range(21):
        if v[i] < near:
            near = v[i]
    tot = 0
    n = 0
    for i in range(21):
        if v[i] <= near + 5:
            tot += ang[i]
            n += 1
    face(tot / n)
    return near / 10


def edge_dist():
    # 지금 자리 · 방향에서 방 가장자리(0 ~ 60 cm 네모)까지 거리 — 퍼지는 ±8° 중 가장 가까운 것
    sx = X + 9 * math.sin(math.radians(TH))
    sy = Y + 9 * math.cos(math.radians(TH))
    best = 999
    for g in range(3):
        a = math.radians(TH + g * 8 - 8)
        dx = math.sin(a)
        dy = math.cos(a)
        if dx > 0.01:
            best = min(best, (60 - sx) / dx)
        if dx < -0.01:
            best = min(best, -sx / dx)
        if dy > 0.01:
            best = min(best, (60 - sy) / dy)
        if dy < -0.01:
            best = min(best, -sy / dy)
    return best


def is_can():
    # 방 가장자리보다 4 cm 넘게 가까우면 방 안의 캔 — 방 밖의 것이면 가장자리보다 멂
    return sonar.distance() / 10 < edge_dist() - 4


def catch_can():
    global X, Y
    aim()
    # 캔이 집게 사이에 올 때까지 앞으로
    start = robot.distance()
    robot.drive(80, 0)
    while sonar.distance() > 25:
        wait(5)
    robot.stop()
    robot.straight(15)
    cm = (robot.distance() - start) / 10
    X += cm * math.sin(math.radians(TH))
    Y += cm * math.cos(math.radians(TH))
    grip.run_angle(500, 90)


NX = []
NY = []
follow_line()
forward(10)
# 입구에서는 가까운 것(17 cm 안)만 — 더 먼 것은 방 가운데에서 다시 봄(경기장에 벽이 있는 경우 비스듬한 벽도 거름)
cx, cy = find_can(17)
found = False
for t in range(4):
    if cx < 0:
        # 방 가운데로 가서 다시 찾음 — 두 번 캔이 아니었으면 안쪽 구석이 잘 보이는 자리(42, 42)로
        if t < 2:
            goto(30, 30)
        else:
            goto(42, 42)
        cx, cy = find_can(120)
    if cx < 0:
        break
    # 캔에서 20 cm 앞 자리까지 가서 겨눈 뒤, 정말 캔인지 봄
    dx = cx - X
    dy = cy - Y
    n = math.sqrt(dx * dx + dy * dy)
    if n > 22:
        goto(cx - dx / n * 20, cy - dy / n * 20)
    else:
        face(math.degrees(math.atan2(dx, dy)))
    aim()
    if is_can():
        found = True
        break
    # 캔이 아니었음 — 그 자리를 적어 두고 다음 것을 찾음
    NX.append(cx)
    NY.append(cy)
    cx = -1
if not found:
    ev3.screen.print("no victim")
else:
    catch_can()
    # 초록 칸(왼쪽 위) 안쪽으로 — 캔이 로봇 앞 11 cm 에 있으니 그만큼 앞에서 멈춤
    tx = 14
    ty = 46
    ux = tx - X
    uy = ty - Y
    n = math.sqrt(ux * ux + uy * uy)
    goto(tx - ux / n * 11, ty - uy / n * 11)
    grip.run_angle(500, -90)
    forward(-12)
robot.stop()
ev3.speaker.beep()
