# mat: maze
# 로보컵 메이즈 베이직 — 위의 '🤖 매트에서 실행' 을 눌러 보세요
# 오른손 법칙(오른쪽 벽을 따라가기)으로 25 cm 칸을 한 칸씩 가요. 미로는 경기마다 새로 만들어져서
# 길을 미리 정해 둘 수 없어요 — 칸마다 초음파로 오른쪽 · 앞에 벽이 있는지 보고 정해요.
# 검정 칸에서는 화면에 D, 빨강 칸에서는 화면에 F + 빨간 불을 켜고, 칸을 떠날 때 지워요.
# 두 미션을 다 하면 파란 선(출구)을 넘어 멈춰요. 미션 전에 출구를 만나면 막다른 길처럼 돌아 나와요.
# 꽂는 곳: 모터 B · C (바퀴), 센서 1 컬러(바닥) · 2 초음파(앞) · 3 초음파(오른쪽) · 4 자이로
from pybricks.hubs import EV3Brick
from pybricks.ev3devices import Motor, ColorSensor, UltrasonicSensor, GyroSensor
from pybricks.parameters import Port, Color
from pybricks.robotics import DriveBase
from pybricks.tools import wait

ev3 = EV3Brick()
robot = DriveBase(Motor(Port.B), Motor(Port.C), wheel_diameter=56, axle_track=120)
robot.settings(straight_speed=300, turn_rate=180)
eye = ColorSensor(Port.S1)
front = UltrasonicSensor(Port.S2)
side = UltrasonicSensor(Port.S3)
gyro = GyroSensor(Port.S4)

CELL = 250          # 한 칸(mm)
OPEN = 150          # 이보다 멀면 벽이 없음(mm)
SIDE = 70           # 가운데로 갈 때 오른쪽 벽까지(mm)
STOP = 30           # 앞 벽 앞에 설 거리(mm)

gyro.reset_angle(0)
T = 0               # 가야 할 방향(도) — 자이로로 맞춤
black = False
red = False


def turn_to(t):
    # 자이로가 t 도가 되게 돎(두 번에 나눠 정확하게)
    robot.turn(t - gyro.angle())
    e = t - gyro.angle()
    if abs(e) > 1:
        robot.turn(e)


def forward_cell():
    # 한 칸 앞으로 — 자이로로 곧게, 오른쪽 벽이 있으면 벽과 거리를 맞춤. 파란 선을 보면 'exit'
    robot.reset()
    while robot.distance() < CELL:
        if front.distance() < STOP:
            break
        if eye.color() == Color.BLUE:
            robot.stop()
            return 'exit'
        steer = (T - gyro.angle()) * 3
        r = side.distance()
        if r < OPEN:
            steer += max(-15, min(15, (r - SIDE) * 0.4))
        robot.drive(250, steer)
    robot.stop()
    # 앞에 벽이 있으면 벽에서 정해진 거리에 서서 칸 가운데로 맞춤
    f = front.distance()
    if f < OPEN:
        robot.straight(f - STOP)
    return 'ok'


def missions():
    # 지금 칸의 바닥 색으로 미션
    global black, red
    c = eye.color()
    if c == Color.BLACK and not black:
        ev3.screen.clear()
        ev3.screen.draw_text(80, 50, 'D')
        wait(800)
        ev3.screen.clear()           # 칸을 떠날 때 지움
        black = True
    elif c == Color.RED and not red:
        ev3.screen.clear()
        ev3.screen.draw_text(80, 50, 'F')
        ev3.light.on(Color.RED)
        wait(800)
        ev3.screen.clear()
        ev3.light.on(Color.GREEN)
        red = True


while True:
    missions()
    if side.distance() > OPEN:
        # 오른쪽이 열렸으면 오른쪽으로
        T += 90
        turn_to(T)
    elif front.distance() > OPEN:
        pass
    else:
        # 막혔으면 왼쪽으로 돌고 다시 봄
        T -= 90
        turn_to(T)
        continue
    if forward_cell() == 'exit':
        if black and red:
            robot.straight(250)      # 파란 선을 몸 전체가 넘게
            robot.stop()
            break
        # 아직 미션이 남았으면 출구를 벽처럼 — 칸 가운데로 돌아와 뒤로 돎
        robot.straight(-robot.distance())
        T += 180
        turn_to(T)

ev3.speaker.beep()
