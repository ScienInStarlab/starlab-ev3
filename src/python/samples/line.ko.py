# 선 따라가기 — 벗어난 만큼 꺾는 비례 제어
# 꽂는 곳: 모터 B · C (바퀴), 센서 3 컬러 / 가운데 버튼 = 다음 · 끝
from pybricks.hubs import EV3Brick
from pybricks.ev3devices import Motor, ColorSensor
from pybricks.parameters import Port, Button
from pybricks.robotics import DriveBase
from pybricks.tools import wait

ev3 = EV3Brick()
robot = DriveBase(Motor(Port.B), Motor(Port.C), 56, 120)
light = ColorSensor(Port.S3)

SPEED = 100                             # mm/s
GAIN = 1.5                              # 클수록 세게 꺾음 — 흔들리면 줄이기


def center():
    return Button.CENTER in ev3.buttons.pressed()


def measure(name):
    """가운데 버튼을 누르면 그때 밝기를 돌려줌"""
    print("put on", name)
    print("and press center")
    while not center():
        wait(10)
    value = light.reflection()
    while center():                     # 손을 뗄 때까지
        wait(10)
    print(name, "=", value)
    ev3.speaker.beep()
    return value


black = measure("black")
white = measure("white")
target = (black + white) / 2            # 검정과 흰색의 가운데 = 선의 가장자리
print("target", target)
wait(1000)

count = 0
while not center():
    error = light.reflection() - target
    turn = error * GAIN                 # 많이 벗어날수록 많이 꺾음
    robot.drive(SPEED, turn)
    if count % 25 == 0:                 # 가끔만 화면에 보여 줌
        ev3.screen.clear()
        ev3.screen.draw_text(10, 30, f"error {error:.0f}")
        ev3.screen.draw_text(10, 50, f"turn  {turn:.0f}")
    count += 1
    wait(10)

robot.stop()
