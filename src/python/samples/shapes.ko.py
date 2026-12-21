# 도형 그리며 달리기 — 함수와 반복
# 꽂는 곳: 모터 B · C (바퀴)
from pybricks.hubs import EV3Brick
from pybricks.ev3devices import Motor
from pybricks.parameters import Port
from pybricks.robotics import DriveBase
from pybricks.tools import wait

ev3 = EV3Brick()
left = Motor(Port.B)
right = Motor(Port.C)
# 바퀴 지름 56mm, 두 바퀴 사이 120mm — 내 로봇에 맞게 고치기
robot = DriveBase(left, right, wheel_diameter=56, axle_track=120)
robot.settings(200, 120)                # 직진 mm/초, 회전 도/초


def polygon(sides, length):
    """변이 sides 개인 도형을 한 바퀴 그림"""
    for i in range(sides):
        print("side", i + 1, "of", sides)
        robot.straight(length)
        robot.turn(360 / sides)         # 삼각형 120도, 사각형 90도 …
    ev3.speaker.beep()


for n in [3, 4, 6]:
    ev3.screen.clear()
    polygon(n, 150)
    wait(1000)

robot.straight(-100)                    # 음수는 뒤로
ev3.screen.clear()
print("total angle", robot.angle())
wait(2000)
