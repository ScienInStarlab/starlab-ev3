# mat: line
# 매트에서 선 따라가기 — 위의 '🤖 매트에서 실행' 을 눌러 보세요
# 가상 매트의 검은 선을 따라 한 바퀴 돌고, 빨간 칸에 오면 멈춰요.
# 꽂는 곳: 모터 B · C (바퀴), 센서 3 컬러 — 진짜 로봇에서도 그대로 돌아요
from pybricks.hubs import EV3Brick
from pybricks.ev3devices import Motor, ColorSensor
from pybricks.parameters import Port, Color
from pybricks.robotics import DriveBase
from pybricks.tools import wait

ev3 = EV3Brick()
left = Motor(Port.B)
right = Motor(Port.C)
robot = DriveBase(left, right, wheel_diameter=56, axle_track=120)
eye = ColorSensor(Port.S3)

TARGET = 35                             # 검정(5)과 흰색(65)의 가운데 = 선의 가장자리
GAIN = 3                                # 클수록 세게 꺾음 — 흔들리면 줄이기

count = 0
while True:
    # 처음 3초는 빨간 칸을 보지 않음(출발하자마자 멈추지 않게)
    if count > 300 and eye.color() == Color.RED:
        break
    error = eye.reflection() - TARGET   # 흰 쪽이면 +, 검은 쪽이면 −
    robot.drive(120, error * GAIN)      # 벗어난 만큼 꺾음
    count += 1
    wait(10)

robot.stop()
ev3.speaker.beep()
ev3.screen.print("arrived!")
wait(2000)
