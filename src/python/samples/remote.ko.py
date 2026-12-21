# 브릭 버튼으로 운전하기 — if 와 while
# 위 · 아래 = 앞뒤, 왼쪽 · 오른쪽 = 돌기, 가운데 = 끝
# 꽂는 곳: 모터 B · C (바퀴)
from pybricks.hubs import EV3Brick
from pybricks.ev3devices import Motor
from pybricks.parameters import Port, Button, Color
from pybricks.robotics import DriveBase
from pybricks.tools import wait

ev3 = EV3Brick()
robot = DriveBase(Motor(Port.B), Motor(Port.C), 56, 120)

SPEED = 200                             # mm/s
TURN = 90                               # deg/s
shown = ""

while True:
    pressed = ev3.buttons.pressed()     # 지금 눌린 버튼들
    if Button.CENTER in pressed:
        break
    speed = 0
    turn = 0
    text = "stop"
    if Button.UP in pressed:
        speed = SPEED
        text = "forward"
    elif Button.DOWN in pressed:
        speed = -SPEED
        text = "back"
    if Button.LEFT in pressed:
        turn = -TURN
        text = "left"
    elif Button.RIGHT in pressed:
        turn = TURN
        text = "right"

    if speed == 0 and turn == 0:
        robot.stop()
    else:
        robot.drive(speed, turn)

    if text != shown:                   # 바뀌었을 때만 화면을 새로 그림
        ev3.screen.clear()
        ev3.screen.draw_text(50, 50, text)
        ev3.light.on(Color.RED if text == "stop" else Color.GREEN)
        shown = text
    wait(20)

robot.stop()
ev3.speaker.beep()
