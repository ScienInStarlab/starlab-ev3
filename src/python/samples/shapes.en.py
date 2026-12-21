# Driving in shapes - functions and loops
# Ports: motors B and C (wheels)
from pybricks.hubs import EV3Brick
from pybricks.ev3devices import Motor
from pybricks.parameters import Port
from pybricks.robotics import DriveBase
from pybricks.tools import wait

ev3 = EV3Brick()
left = Motor(Port.B)
right = Motor(Port.C)
# wheel 56 mm, 120 mm apart - change to fit your robot
robot = DriveBase(left, right, wheel_diameter=56, axle_track=120)
robot.settings(200, 120)                # mm/s straight, deg/s turning


def polygon(sides, length):
    """Drive around a shape with this many sides"""
    for i in range(sides):
        print("side", i + 1, "of", sides)
        robot.straight(length)
        robot.turn(360 / sides)         # triangle 120, square 90 ...
    ev3.speaker.beep()


for n in [3, 4, 6]:
    ev3.screen.clear()
    polygon(n, 150)
    wait(1000)

robot.straight(-100)                    # negative goes backward
ev3.screen.clear()
print("total angle", robot.angle())
wait(2000)
