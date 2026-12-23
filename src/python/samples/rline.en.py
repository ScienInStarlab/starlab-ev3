# mat: rline
# RoboCupJunior Rescue Line (stage 1): follow the line with a Pixy2 camera. Click '🤖 Run on the mat' above
# The Pixy2 line tracking mode finds the line on the floor ahead and reports a 'vector'. Turning so the vector's
# head (x) stays in the middle (64) follows curves, corners and gaps. Two color sensors underneath see the green
# markers before an intersection, the crossing line and the red strip on the goal tile.
# At the crossing line just after a green marker it turns that way; green on both sides is a dead end: turn around.
# Ports: motors B and C drive the wheels, sensor 1 Pixy2 (LEGO firmware, line tracking), 2 left color, 3 right color
from pybricks.hubs import EV3Brick
from pybricks.ev3devices import Motor, ColorSensor
from pybricks.iodevices import Pixy2
from pybricks.parameters import Port, Color
from pybricks.robotics import DriveBase
from pybricks.tools import wait

ev3 = EV3Brick()
robot = DriveBase(Motor(Port.B), Motor(Port.C), wheel_diameter=56, axle_track=120)
pixy = Pixy2(Port.S1)
left = ColorSensor(Port.S2)
right = ColorSensor(Port.S3)

SPEED = 100     # forward speed, mm/s
GAIN = 1.6      # turn rate (deg/s) per unit the vector is off the middle
DARK = 30
# Where green was seen (distance driven, mm): if the crossing line (both sensors black) comes within 6 cm, obey it
green_l = -1000
green_r = -1000
crossed = -1000 # where it last crossed a line
last_x = 64     # the last vector head x seen

while True:
    cl = left.color()
    cr = right.color()
    if cl == Color.RED or cr == Color.RED:
        # the red strip on the goal tile
        break
    d = robot.distance()
    bl = left.reflection() < DARK and cl != Color.GREEN
    br = right.reflection() < DARK and cr != Color.GREEN
    # green within 4 cm after a crossing line (both sensors black) belongs to the far side of that intersection: ignore it
    if d - crossed > 40:
        if cl == Color.GREEN:
            green_l = d
        if cr == Color.GREEN:
            green_r = d
    seen_l = d - green_l < 60
    seen_r = d - green_r < 60
    if bl and br and (seen_l or seen_r):
        # the intersection right after a green marker: drive 7 cm more so the wheel axle is over its centre, then turn
        if seen_l and seen_r:
            robot.turn(180)
        elif seen_l:
            robot.straight(70)
            robot.turn(-90)
        else:
            robot.straight(70)
            robot.turn(90)
        green_l = -1000
        green_r = -1000
        last_x = 64
        continue
    if bl and br:
        crossed = d
    x, code, branches, back = pixy.line()
    if x < 0:
        # no line in view: if it was just lost at one edge (a sharp corner), spin that way; otherwise it is a gap, go straight
        if last_x < 24:
            robot.drive(0, -120)
        elif last_x > 104:
            robot.drive(0, 120)
        else:
            robot.drive(SPEED, 0)
    else:
        # the vector's head to the right of 64: turn right, slower the further it is off
        last_x = x
        err = x - 64
        robot.drive(SPEED - abs(err), err * GAIN)
    wait(10)

robot.stop()
ev3.speaker.beep()
