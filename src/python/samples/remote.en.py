# Drive with the brick buttons - if and while
# Up / Down = move, Left / Right = turn, center = end
# Ports: motors B and C (wheels)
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
    pressed = ev3.buttons.pressed()     # buttons held right now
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

    if text != shown:                   # redraw only when it changes
        ev3.screen.clear()
        ev3.screen.draw_text(50, 50, text)
        ev3.light.on(Color.RED if text == "stop" else Color.GREEN)
        shown = text
    wait(20)

robot.stop()
ev3.speaker.beep()
