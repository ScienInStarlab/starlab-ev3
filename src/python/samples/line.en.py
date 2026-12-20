# Follow a line - steer in proportion to the error
# Ports: motors B and C (wheels), sensor 3 color / center button = next, end
from pybricks.hubs import EV3Brick
from pybricks.ev3devices import Motor, ColorSensor
from pybricks.parameters import Port, Button
from pybricks.robotics import DriveBase
from pybricks.tools import wait

ev3 = EV3Brick()
robot = DriveBase(Motor(Port.B), Motor(Port.C), 56, 120)
light = ColorSensor(Port.S3)

SPEED = 100                             # mm/s
GAIN = 1.5                              # bigger turns harder - lower it if it wobbles


def center():
    return Button.CENTER in ev3.buttons.pressed()


def measure(name):
    """Returns the brightness when the center button is pressed"""
    print("put on", name)
    print("and press center")
    while not center():
        wait(10)
    value = light.reflection()
    while center():                     # until it is released
        wait(10)
    print(name, "=", value)
    ev3.speaker.beep()
    return value


black = measure("black")
white = measure("white")
target = (black + white) / 2            # halfway = the edge of the line
print("target", target)
wait(1000)

count = 0
while not center():
    error = light.reflection() - target
    turn = error * GAIN                 # the further off, the harder the turn
    robot.drive(SPEED, turn)
    if count % 25 == 0:                 # show it only now and then
        ev3.screen.clear()
        ev3.screen.draw_text(10, 30, f"error {error:.0f}")
        ev3.screen.draw_text(10, 50, f"turn  {turn:.0f}")
    count += 1
    wait(10)

robot.stop()
