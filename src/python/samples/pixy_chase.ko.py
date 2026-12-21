# 색 물체 따라가기 — Pixy2 가 서명 1 물체를 찾아 그쪽으로 가요
# Pixy2(레고판)를 1번 포트에, 바퀴 모터를 B · C 에 꽂아요.
# 가상 브릭: 1번 센서를 Pixy2 로 하고 '서명 1' 을 고른 뒤 물체를 끌어 보세요.
from pybricks.hubs import EV3Brick
from pybricks.ev3devices import Motor
from pybricks.iodevices import Pixy2
from pybricks.parameters import Port, Button
from pybricks.robotics import DriveBase
from pybricks.tools import wait

ev3 = EV3Brick()
left = Motor(Port.B)
right = Motor(Port.C)
robot = DriveBase(left, right, wheel_diameter=56, axle_track=120)
pixy = Pixy2(Port.S1)

while Button.CENTER not in ev3.buttons.pressed():
    count, x, y, w, h = pixy.signature(1)
    ev3.screen.clear()
    if count == 0:
        # 안 보이면 제자리에서 천천히 돌며 찾기
        ev3.screen.print("searching")
        robot.drive(0, 40)
    else:
        # 가운데(128)에서 벗어난 만큼 돌고, 크게 보이면(가까우면) 멈춤
        turn = (x - 128) * 0.8
        speed = 0 if w > 120 else 100
        ev3.screen.print("x", x)
        ev3.screen.print("size", w)
        robot.drive(speed, turn)
    wait(50)
robot.stop()
