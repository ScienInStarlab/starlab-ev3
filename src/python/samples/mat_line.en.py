# mat: line
# Follow the line on the mat — click '🤖 Run on the mat' above
# Goes once around the black line on the virtual mat and stops on the red square.
# Plug in: motors B and C (wheels), sensor 3 color — it runs the same on a real robot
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

TARGET = 35                             # halfway between black (5) and white (65) = the line edge
GAIN = 3                                # bigger turns harder — lower it if it wobbles

count = 0
while True:
    # ignore red for the first 3 seconds (so it does not stop right away)
    if count > 300 and eye.color() == Color.RED:
        break
    error = eye.reflection() - TARGET   # + on the white side, − on the black side
    robot.drive(120, error * GAIN)      # turn as far as it is off
    count += 1
    wait(10)

robot.stop()
ev3.speaker.beep()
ev3.screen.print("arrived!")
wait(2000)
